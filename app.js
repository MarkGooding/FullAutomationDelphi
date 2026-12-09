/**
 * Delphi study — what clinicians want from full automation of radiotherapy planning.
 * Phase 1: register -> background -> the Delphi process -> one open question.
 * Static site: answers are kept in the browser as the participant goes, and
 * sent to Supabase on registration and on submission.
 */

// ============================================================================
// 1. CONFIGURATION
// ============================================================================
const CONFIG = {
  PHASE: 1,
  // Change whenever you change the question wording, so each answer records
  // which wording was answered.
  INSTRUMENT_VERSION: '2026-12-08b', // b: up to three suggestions about evidence

  // Phase 1 question. Keep the id stable once the study is live.
  QUESTION_ID: 'P1_Q1',

  // From Supabase > Project Settings > API (the publishable / anon key).
  // Set these to this study's own Supabase project; see supabase/schema.sql.
  SUPABASE_URL: 'https://luenkvuoefcfamaprkrz.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_kfhIaucAgiD1OXsfmtZ63Q_S-JusTgH',
  SUPABASE_TABLE: 'full_automation_responses',

  SUGGESTION_COUNT: 3,          // answer boxes; at least one is required
  SUGGESTION_MAX_LENGTH: 1500,  // characters per box
  SUGGESTION_LONG_WORDS: 60,    // show a 'keep it brief' nudge above this

  // Shows the yellow "Draft text" flags on placeholder copy in index.html.
  // Set to false once the text has been finalised.
  SHOW_DRAFT_FLAGS: false
};
const STORAGE_KEY = `delphi_fullauto_phase${CONFIG.PHASE}_${CONFIG.INSTRUMENT_VERSION}`;
const STAGES = ['intro', 'background', 'process', 'register', 'question', 'done'];
const STEP_LABELS = { background: 'Background', process: 'The Delphi process', register: 'Register', question: 'Your suggestions' };

// ============================================================================
// 2. STATE
// ============================================================================
let supabaseClient = null;
let saveTimer = null;
let state = initialState();

function initialState() {
  return {
    stage: 'intro',
    attemptId: makeId(),
    phase: CONFIG.PHASE,
    participant: { name: '', email: '', profession: '', profession_other: '', years: '', country: '', focus_group: '', focus_group_other: '', affiliation: '', consent: false },
    answers: ['', '', ''], // one per suggestion box
    answerFirstAt: null,
    answerLastAt: null,
    pagesViewed: {}, // { background: iso, process: iso, question: iso }
    registeredAt: null,
    registrationSent: false,
    seq: 0,
    submittedAt: null
  };
}

function makeId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint32Array(10);
  (window.crypto || window.msCrypto).getRandomValues(buf);
  return 'FAD-' + Array.from(buf, (v) => chars[v % chars.length]).join('');
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    flashSaved();
  } catch (e) {
    console.warn('Could not save to this browser:', e);
  }
}

function saveStateSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveState, 400);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    const base = initialState();
    return {
      ...base,
      ...saved,
      participant: { ...base.participant, ...(saved.participant || {}) },
      pagesViewed: saved.pagesViewed || {},
      answers: base.answers.map((_, i) => (Array.isArray(saved.answers) && saved.answers[i]) || '')
    };
  } catch (e) {
    console.warn('Could not read the saved copy:', e);
    return null;
  }
}

function flashSaved() {
  const el = document.getElementById('save-indicator');
  if (!el || state.stage !== 'question') return;
  el.textContent = 'Saved in this browser';
  el.classList.remove('hidden');
}

// ============================================================================
// 3. START-UP
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.js-phase').forEach((el) => (el.textContent = CONFIG.PHASE));
  document.body.classList.toggle('hide-draft-flags', !CONFIG.SHOW_DRAFT_FLAGS);
  document.querySelectorAll('[data-suggestion]').forEach((el) => (el.maxLength = CONFIG.SUGGESTION_MAX_LENGTH));
  initSupabase();
  bindEvents();
  const saved = loadState();
  if (saved) state = saved;
  if (!STAGES.includes(state.stage)) state.stage = 'intro';
  // Never skip registration: the question needs a registered participant.
  if ((state.stage === 'question' || state.stage === 'done') && !state.registeredAt) state.stage = 'register';
  showStage(state.stage);
});

function initSupabase() {
  const configured =
    CONFIG.SUPABASE_URL && !CONFIG.SUPABASE_URL.startsWith('YOUR_') &&
    CONFIG.SUPABASE_ANON_KEY && !CONFIG.SUPABASE_ANON_KEY.startsWith('YOUR_');
  if (window.supabase && configured) {
    try {
      supabaseClient = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
    } catch (err) {
      console.warn('Supabase could not be initialised:', err);
    }
  } else if (!configured) {
    console.warn('Supabase is not configured (CONFIG.SUPABASE_URL / SUPABASE_ANON_KEY in app.js).');
  }
}

// ============================================================================
// 4. STAGES
// ============================================================================
function showStage(stage) {
  state.stage = stage;
  if (STEP_LABELS[stage] && !state.pagesViewed[stage]) state.pagesViewed[stage] = new Date().toISOString();
  saveState(); // a refresh returns to the same page
  STAGES.forEach((s) => document.getElementById(`stage-${s}`).classList.toggle('hidden', s !== stage));
  document.getElementById('save-indicator').classList.toggle('hidden', stage !== 'question');
  renderSteps();
  if (stage === 'register') renderRegister();
  if (stage === 'question') renderQuestion();
  if (stage === 'done') renderDone();
  window.scrollTo({ top: 0 });
}

function renderSteps() {
  const nav = document.getElementById('steps');
  const keys = Object.keys(STEP_LABELS);
  const current = keys.indexOf(state.stage);
  nav.classList.toggle('hidden', current < 0);
  if (current < 0) return;
  nav.querySelector('ol').innerHTML = keys
    .map((k, i) => {
      const cls = i === current ? 'bg-brand-navy text-white' : i < current ? 'bg-brand-light text-brand-navy' : 'bg-white text-slate-400 border border-slate-200';
      return `<li class="flex items-center gap-2">${i ? '<span class="text-slate-300">›</span>' : ''}<span class="px-3 py-1 rounded-full ${cls}">${i + 1}. ${STEP_LABELS[k]}</span></li>`;
    })
    .join('');
}

function renderRegister() {
  const p = state.participant;
  document.getElementById('input-name').value = p.name;
  document.getElementById('input-email').value = p.email;
  document.getElementById('input-profession').value = p.profession;
  document.getElementById('input-profession-other').value = p.profession_other;
  document.getElementById('input-years').value = p.years;
  document.getElementById('input-country').value = p.country;
  document.getElementById('input-focus-group').value = p.focus_group;
  document.getElementById('input-focus-group-other').value = p.focus_group_other;
  document.getElementById('input-affiliation').value = p.affiliation;
  document.getElementById('input-consent').checked = p.consent;
  toggleProfessionOther();
  toggleFocusGroupOther();
}

function toggleFocusGroupOther() {
  const other = document.getElementById('input-focus-group').value === 'Other';
  document.getElementById('focus-group-other-wrap').classList.toggle('hidden', !other);
  document.getElementById('focus-group-other-wrap').classList.toggle('block', other);
}

function toggleProfessionOther() {
  const other = document.getElementById('input-profession').value === 'Other';
  document.getElementById('profession-other-wrap').classList.toggle('hidden', !other);
  document.getElementById('profession-other-wrap').classList.toggle('block', other);
}

const suggestions = () => state.answers.map((a) => (a || '').trim()).filter(Boolean);
const wordCount = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);

function renderQuestion() {
  document.querySelectorAll('[data-suggestion]').forEach((el) => (el.value = state.answers[el.dataset.suggestion - 1] || ''));
  document.getElementById('submit-error').classList.add('hidden');
  updateAnswerCount();
}

function updateAnswerCount() {
  state.answers.forEach((a, i) => {
    const n = wordCount(a || '');
    const count = document.querySelector(`.js-count[data-for="${i + 1}"]`);
    if (count) count.textContent = n ? `${n} ${n === 1 ? 'word' : 'words'}` : '';
    const long = document.querySelector(`.js-long[data-for="${i + 1}"]`);
    if (long) long.classList.toggle('hidden', n <= CONFIG.SUGGESTION_LONG_WORDS);
  });
  document.getElementById('btn-submit').disabled = suggestions().length === 0;
}

function renderDone() {
  const p = state.participant;
  const when = state.submittedAt ? new Date(state.submittedAt).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' }) : '';
  document.getElementById('done-meta').textContent = `${p.name} · Phase ${CONFIG.PHASE} · submitted ${when} · reference ${state.attemptId}`;
  document.getElementById('done-question').textContent = document.getElementById('question-text').textContent;
  const list = document.getElementById('done-answer');
  list.innerHTML = '';
  suggestions().forEach((t) => {
    const li = document.createElement('li');
    li.className = 'whitespace-pre-line';
    li.textContent = t;
    list.appendChild(li);
  });
}

// ============================================================================
// 5. SAVING TO SUPABASE
// Rows are only ever inserted, never updated: one when the participant
// registers (so we know who is taking part even if they never answer) and one
// on each submission. Analysis uses the latest 'submitted' row per email.
// ============================================================================
function buildRow(event) {
  const p = state.participant;
  const items = suggestions();
  return {
    attempt_id: state.attemptId,
    phase: CONFIG.PHASE,
    instrument_version: CONFIG.INSTRUMENT_VERSION,
    event,
    seq: state.seq,
    participant_name: p.name,
    participant_email: p.email,
    profession: p.profession,
    profession_other: p.profession === 'Other' ? p.profession_other : null,
    years_experience: p.years,
    country: p.country,
    // 'Other' with a name typed in is stored as 'Other: <name>'.
    estro_focus_group: p.focus_group === 'Other' && p.focus_group_other ? `Other: ${p.focus_group_other}` : p.focus_group || null,
    affiliation: p.affiliation || null,
    registered_at: state.registeredAt,
    client_saved_at: new Date().toISOString(),
    // responses.P1_Q1.suggestions holds the separate suggestions in order;
    // text joins them for a quick read in the dashboard.
    responses: items.length
      ? {
          [CONFIG.QUESTION_ID]: {
            question: document.getElementById('question-text').textContent.trim(),
            suggestions: items,
            text: items.map((t, i) => `${i + 1}. ${t}`).join('\n\n'),
            first_answered_at: state.answerFirstAt,
            last_answered_at: state.answerLastAt
          }
        }
      : {},
    pages_viewed: state.pagesViewed
  };
}

async function insertRow(row) {
  const { error } = await supabaseClient.from(CONFIG.SUPABASE_TABLE).insert([row]);
  if (error) throw error;
}

function sendRegistration() {
  if (!supabaseClient || state.registrationSent || !state.registeredAt) return;
  state.seq += 1;
  const row = buildRow('registered');
  const attempt = state.attemptId;
  insertRow(row)
    .then(() => {
      if (state.attemptId === attempt) {
        state.registrationSent = true;
        saveState();
      }
    })
    .catch((err) => console.warn('Registration not saved to the database yet; it will be resent:', err));
}

async function submitAnswer() {
  const btn = document.getElementById('btn-submit');
  const errBox = document.getElementById('submit-error');
  errBox.classList.add('hidden');
  if (suggestions().length === 0) return;

  if (!supabaseClient) {
    errBox.textContent = 'Your suggestions could not be sent because the database connection is not set up. They are still saved in this browser. Please contact the study team.';
    errBox.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Submitting…';
  state.seq += 1;
  try {
    await insertRow(buildRow('submitted'));
    state.registrationSent = true; // the submitted row carries the registration too
    state.submittedAt = new Date().toISOString();
    saveState();
    showStage('done');
  } catch (err) {
    console.error('Submission failed:', err);
    saveState();
    errBox.textContent = 'Your suggestions could not be sent. Please check your internet connection and try again. They are still saved in this browser.';
    errBox.classList.remove('hidden');
  } finally {
    btn.textContent = 'Submit my suggestions';
    updateAnswerCount();
  }
}

// ============================================================================
// 6. EVENTS
// ============================================================================
function bindEvents() {
  document.getElementById('input-profession').addEventListener('change', toggleProfessionOther);
  document.getElementById('input-focus-group').addEventListener('change', toggleFocusGroupOther);

  document.getElementById('register-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = (id) => document.getElementById(id).value.trim();
    const p = {
      name: val('input-name'),
      email: val('input-email'),
      profession: val('input-profession'),
      profession_other: val('input-profession-other'),
      years: val('input-years'),
      country: val('input-country'),
      focus_group: val('input-focus-group'),
      focus_group_other: val('input-focus-group-other'),
      affiliation: val('input-affiliation'),
      consent: document.getElementById('input-consent').checked
    };
    const err = document.getElementById('form-error');
    const problem =
      (!p.name && 'Please enter your name.') ||
      (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email) && 'Please enter a valid email address.') ||
      (!p.profession && 'Please select your profession.') ||
      (p.profession === 'Other' && !p.profession_other && 'Please specify your profession.') ||
      (!p.years && 'Please select your years in this profession.') ||
      (!p.country && 'Please enter your country of practice.') ||
      (!p.consent && 'Please confirm you have read the privacy notice and agree to take part.');
    if (problem) {
      err.textContent = problem;
      err.classList.remove('hidden');
      return;
    }
    err.classList.add('hidden');
    p.email = p.email.toLowerCase();
    const changed = JSON.stringify(p) !== JSON.stringify(state.participant);
    state.participant = p;
    if (!state.registeredAt) state.registeredAt = new Date().toISOString();
    if (changed) state.registrationSent = false; // record corrected details
    sendRegistration();
    showStage('question');
  });

  // Back / next buttons on the information pages
  document.querySelectorAll('[data-go]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!state.registrationSent) sendRegistration(); // retry if the first attempt failed
      // The question page needs a registered participant.
      showStage(b.dataset.go === 'question' && !state.registeredAt ? 'register' : b.dataset.go);
    })
  );

  document.querySelectorAll('[data-suggestion]').forEach((el) => el.addEventListener('input', (e) => {
    state.answers[e.target.dataset.suggestion - 1] = e.target.value;
    const now = new Date().toISOString();
    if (!state.answerFirstAt) state.answerFirstAt = now;
    state.answerLastAt = now;
    updateAnswerCount();
    saveStateSoon();
  }));

  // Flush a pending save if the page is closed or reloaded mid-typing.
  window.addEventListener('pagehide', () => { clearTimeout(saveTimer); saveState(); });

  document.getElementById('btn-submit').addEventListener('click', submitAnswer);
  document.getElementById('btn-edit').addEventListener('click', () => showStage('question'));
  document.getElementById('btn-print').addEventListener('click', () => window.print());
  document.getElementById('btn-clear').addEventListener('click', () =>
    document.getElementById('clear-confirm').classList.remove('hidden')
  );
  document.getElementById('btn-clear-yes').addEventListener('click', () => {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    state = initialState();
    document.getElementById('clear-confirm').classList.add('hidden');
    showStage('intro');
  });
}
