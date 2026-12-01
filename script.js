"use strict";

const find = (selector, parent = document) => parent.querySelector(selector);
const storageKey = "eip-practical-study-v1";
const pageSize = 8;
const questions = QUESTIONS.map((question, index) => ({
  ...question,
  number: index + 1,
  key: question.subject + "|" + question.question,
  searchable: normalize(Object.values(question).join(" ")),
}));
const subjects = [...new Set(questions.map(({ subject }) => subject))];
const search = find("#search");
const subjectSelect = find("#subject");
const coreOnly = find("#core-only");
const results = find("#results");
const heading = find("#view-title");
const theme = find("#theme");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const viewNames = { all: "문제 풀이", summary: "핵심 요약", saved: "북마크", wrong: "오답노트" };
const expanded = new Set();
let view = "all";
let subject = "";
let page = 0;

function readState() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    find("#storage-status").hidden = false;
    return {};
  }
}

const stored = readState();
const state = {
  theme: stored.theme,
  saved: new Set(Array.isArray(stored.saved) ? stored.saved : []),
  grades: new Map(Object.entries(stored.grades ?? {})),
  drafts: new Map(Object.entries(stored.drafts ?? {})),
};

function saveState() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      theme: state.theme,
      saved: [...state.saved],
      grades: Object.fromEntries(state.grades),
      drafts: Object.fromEntries(state.drafts),
    }));
    find("#storage-status").hidden = true;
  } catch {
    find("#storage-status").hidden = false;
  }
}

function normalize(text) {
  return text.normalize("NFKC").toLocaleLowerCase().trim();
}

function applyTheme() {
  const dark = state.theme === "dark" || (!state.theme && systemTheme.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  theme.setAttribute("aria-pressed", String(dark));
  find("span", theme).textContent = dark ? "☀" : "☾";
}

theme.addEventListener("click", () => {
  state.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme();
  saveState();
});
systemTheme.addEventListener("change", applyTheme);
applyTheme();

function renderStats() {
  const done = questions.filter(({ key }) => state.grades.get(key) === "correct").length;
  const percent = Math.round(done / questions.length * 100);
  find("#total").textContent = questions.length;
  find("#core-total").textContent = questions.filter(({ isCore }) => isCore).length;
  find("#percent").textContent = percent + "%";
  find("#done-count").textContent = done + " / " + questions.length + " 완료";
  find("#progress").value = percent;
}

function setSubject(value) {
  subject = value;
  subjectSelect.value = value;
  for (const button of document.querySelectorAll("#subject-buttons button")) {
    button.setAttribute("aria-pressed", String(button.dataset.subject === value));
  }
  page = 0;
  render();
}

for (const value of ["", ...subjects]) {
  const name = value || "전체 과목";
  subjectSelect.add(new Option(name, value));
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.subject = value;
  button.setAttribute("aria-pressed", String(value === ""));
  const label = document.createElement("span");
  label.textContent = name;
  const count = document.createElement("span");
  count.textContent = value ? questions.filter(({ subject }) => subject === value).length : questions.length;
  button.append(label, count);
  button.addEventListener("click", () => setSubject(value));
  find("#subject-buttons").append(button);
}

subjectSelect.addEventListener("change", () => setSubject(subjectSelect.value));
for (const input of [search, coreOnly]) {
  input.addEventListener(input === search ? "input" : "change", () => {
    page = 0;
    render();
  });
}

for (const button of document.querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => {
    view = button.dataset.view;
    page = 0;
    render();
    heading.focus();
  });
}

function formatBlocks(container, text) {
  const parts = text.split(/```[a-z]*\n([\s\S]*?)\n```/gi);
  parts.forEach((part, index) => {
    if (!part.trim()) return;
    if (index % 2 === 0) {
      const paragraph = document.createElement("p");
      paragraph.textContent = part.trim();
      container.append(paragraph);
      return;
    }
    const block = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = part;
    block.tabIndex = 0;
    block.append(code);
    container.append(block);
  });
}

function createCard(question) {
  const { key, number, isCore, subject, explanation } = question;
  const card = find("#question-template").content.firstElementChild.cloneNode(true);
  const prompt = find(".prompt", card);
  const bookmark = find(".bookmark", card);
  const panel = find(".reveal-panel", card);
  const reveal = find(".reveal", card);
  const draft = find("textarea", card);
  const correct = find(".correct", card);
  const wrong = find(".wrong", card);
  const clear = find(".clear-grade", card);
  card.id = "question-" + number;
  panel.id = "solution-" + number;
  prompt.id = "prompt-" + number;
  reveal.setAttribute("aria-controls", panel.id);
  draft.setAttribute("aria-describedby", prompt.id);
  find(".question-number", card).textContent = "Q" + String(number).padStart(2, "0");
  find(".subject-badge", card).textContent = subject;
  find(".core-badge", card).hidden = !isCore;
  const codeStart = question.question.indexOf("\n```");
  prompt.textContent = codeStart < 0 ? question.question : question.question.slice(0, codeStart);
  if (codeStart >= 0) formatBlocks(find(".prompt-code", card), question.question.slice(codeStart));
  formatBlocks(find(".answer", card), question.answer);
  find(".explanation", card).textContent = explanation;
  draft.value = state.drafts.get(key) ?? "";
  draft.addEventListener("input", () => {
    if (draft.value) state.drafts.set(key, draft.value);
    else state.drafts.delete(key);
    saveState();
  });

  function updateBookmark() {
    const saved = state.saved.has(key);
    bookmark.setAttribute("aria-pressed", String(saved));
    bookmark.setAttribute("aria-label", number + "번 문제 북마크");
    bookmark.title = saved ? "북마크 해제" : "북마크 추가";
  }
  updateBookmark();
  bookmark.addEventListener("click", () => {
    if (state.saved.has(key)) state.saved.delete(key);
    else state.saved.add(key);
    saveState();
    if (view === "saved") {
      render();
      heading.focus();
    } else {
      updateBookmark();
    }
  });

  function updateReveal() {
    const open = expanded.has(key);
    reveal.setAttribute("aria-expanded", String(open));
    reveal.firstChild.nodeValue = open ? "정답 및 해설 접기 " : "정답 및 해설 보기 ";
    panel.classList.toggle("is-open", open);
    panel.inert = !open;
  }
  updateReveal();
  reveal.addEventListener("click", () => {
    if (expanded.has(key)) expanded.delete(key);
    else expanded.add(key);
    updateReveal();
  });

  function updateGrade() {
    const grade = state.grades.get(key);
    correct.setAttribute("aria-pressed", String(grade === "correct"));
    wrong.setAttribute("aria-pressed", String(grade === "wrong"));
    find(".done-badge", card).hidden = grade !== "correct";
    clear.hidden = !grade;
  }

  function gradeAs(grade) {
    if (grade) state.grades.set(key, grade);
    else state.grades.delete(key);
    saveState();
    renderStats();
    if (view === "wrong" && grade !== "wrong") {
      render();
      heading.focus();
    } else {
      updateGrade();
      if (!grade) correct.focus();
    }
  }

  updateGrade();
  correct.addEventListener("click", () => gradeAs("correct"));
  wrong.addEventListener("click", () => gradeAs("wrong"));
  clear.addEventListener("click", () => gradeAs(null));
  return card;
}

function makeSummary(name) {
  const card = document.createElement("article");
  card.className = "card summary";
  const title = document.createElement("h3");
  title.textContent = name;
  const list = document.createElement("dl");
  for (const [term, explanation] of SUMMARIES[name]) {
    const item = document.createElement("dt");
    const description = document.createElement("dd");
    item.textContent = term;
    description.textContent = explanation;
    list.append(item, description);
  }
  card.append(title, list);
  return card;
}

function showEmpty(message, canReset) {
  const empty = document.createElement("div");
  empty.className = "card empty";
  const text = document.createElement("p");
  text.textContent = message;
  empty.append(text);
  if (canReset) {
    const reset = document.createElement("button");
    reset.textContent = "필터 초기화";
    reset.addEventListener("click", () => {
      search.value = "";
      coreOnly.checked = false;
      setSubject("");
      search.focus();
    });
    empty.append(reset);
  }
  results.append(empty);
}

function render() {
  for (const button of document.querySelectorAll("[data-view]")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  }
  heading.textContent = viewNames[view];
  const summary = view === "summary";
  find("#core-filter").hidden = summary;
  const terms = normalize(search.value).split(/\s+/).filter(Boolean);
  const inSubject = (name) => !subject || subject === name;
  const matches = (text) => terms.every((term) => text.includes(term));
  const hasFilters = Boolean(subject || terms.length || (!summary && coreOnly.checked));
  results.replaceChildren();

  let visible = [];
  if (summary) {
    visible = subjects.filter((name) => inSubject(name) && matches(normalize([name, ...SUMMARIES[name].flat()].join(" "))));
    results.append(...visible.map(makeSummary));
  } else {
    visible = questions.filter((question) => {
      if (!inSubject(question.subject) || !matches(question.searchable)) return false;
      if (coreOnly.checked && !question.isCore) return false;
      if (view === "saved") return state.saved.has(question.key);
      if (view === "wrong") return state.grades.get(question.key) === "wrong";
      return true;
    });
    const lastPage = Math.max(0, Math.ceil(visible.length / pageSize) - 1);
    page = Math.min(page, lastPage);
    const offset = page * pageSize;
    results.append(...visible.slice(offset, offset + pageSize).map(createCard));
  }

  if (!visible.length) {
    let message = "조건에 맞는 결과가 없습니다.";
    if (!hasFilters && view === "saved") message = "아직 저장한 문제가 없습니다. 문제 카드에서 북마크를 눌러 주세요.";
    if (!hasFilters && view === "wrong") message = "아직 기록된 오답이 없습니다. 채점할 때 ‘틀렸어요’를 누르면 여기에 모입니다.";
    showEmpty(message, hasFilters);
  }

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  find("#result-count").textContent = "총 " + visible.length + (summary ? "과목" : "문제");
  find("#pagination").hidden = summary || totalPages <= 1;
  find("#page-number").textContent = (page + 1) + " / " + totalPages;
  find("#previous").disabled = page === 0;
  find("#next").disabled = page >= totalPages - 1;
}

function turnPage(delta) {
  page += delta;
  render();
  heading.focus();
  heading.scrollIntoView({ block: "start" });
}
find("#previous").addEventListener("click", () => turnPage(-1));
find("#next").addEventListener("click", () => turnPage(1));
renderStats();
render();
