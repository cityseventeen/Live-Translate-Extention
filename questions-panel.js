import { listQuestions, deleteQuestions } from './transcripts.js';
import { questionContext } from './study-notes.js';
import { sessionResults } from './session-results.js';

const field = id => document.getElementById(id);
const selector = field('question-source');
const remove = field('delete-questions');
let unsaved = [];

function render(rows, sessionId) {
  const turns = rows.concat(unsaved.filter(turn => !sessionId || turn.sessionId === sessionId));
  turns.sort((a, b) => b.index - a.index);
  field('conversation').replaceChildren(...turns.map(turn => {
    const article = document.createElement('article');
    const question = document.createElement('strong');
    question.textContent = turn.question;
    const answer = document.createElement('p');
    answer.textContent = turn.answer;
    const context = document.createElement('small');
    context.textContent = questionContext(turn) + (turn.unsaved ? ' · Non salvata' : '');
    article.append(question, answer, context);
    return article;
  }));
  remove.disabled = !rows.length;
}

const archive = sessionResults(selector, listQuestions, 'index', 'Nessuna domanda salvata', render);
export const refreshQuestions = archive.refresh;

export function renderQuestions(state) {
  const previous = unsaved.at(-1);
  unsaved = (state.turns || []).filter(turn => turn.unsaved);
  if (previous?.index !== unsaved.at(-1)?.index || previous?.sessionId !== unsaved.at(-1)?.sessionId) archive.show();
  archive.setSession(state).catch(error => { field('notice').textContent = error.message; });
}

remove.onclick = async () => {
  if (!confirm('Eliminare le domande e le risposte salvate per questa sessione?')) return;
  try {
    await deleteQuestions(selector.value);
    await refreshQuestions();
    chrome.runtime.sendMessage({ target: 'panel', type: 'questions' }).catch(() => {});
  } catch (error) { field('notice').textContent = error.message; }
};
