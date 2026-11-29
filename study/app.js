// 會考複習 — chapter review, practice tests, scoring, and read-aloud.
// Content lives in data/*.js, each calling STUDY.add({...}).

const app = document.getElementById("app");
const LETTERS = ["A", "B", "C", "D"];
// Front-page matrix. A cell is built when a data file has matching subject + name.
const SUBJECTS = [
	{ name: "國文" }, { name: "英語" }, { name: "數學" }, { name: "自然" },
	{ group: "社會", name: "地理" }, { group: "社會", name: "歷史" }, { group: "社會", name: "公民" },
	{ name: "藝術" }, { name: "科技" }, { name: "綜合活動" }, { name: "健康與體育" },
];
const GRADES = ["七上", "七下", "八上", "八下", "九上", "九下"];
const HISTORY_KEY = "studyplan.history.v1";
const VOICE_KEY = "studyplan.voice";
const RATE_KEY = "studyplan.rate";

// ---------- storage (works in file:// in Edge/Chrome; fails soft elsewhere) ----------
function store(key, value) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } }
function recall(key) { try { return localStorage.getItem(key); } catch { return null; } }
function history() { try { return JSON.parse(recall(HISTORY_KEY)) || []; } catch { return []; } }
function addResult(result) { const h = history(); h.push(result); store(HISTORY_KEY, JSON.stringify(h)); }

// ---------- data lookup ----------
function allChapters() { return STUDY.terms.flatMap((t) => t.chapters.map((c) => ({ term: t, chapter: c, key: t.id + "-" + c.id }))); }
function findChapter(key) { return allChapters().find((x) => x.key === key); }
function findTerm(subject, grade) { return STUDY.terms.find((t) => t.subject === subject && t.name === grade); }
function subjectLabel(term) { const s = SUBJECTS.find((x) => x.name === term.subject); return s && s.group ? `${s.group}・${term.subject}` : term.subject; }
function termTitle(term) { return `${subjectLabel(term)}｜${term.name}（${term.publisher}版）`; }
function termLink(term) { return `#/term/${term.id}`; }

// ---------- read-aloud ----------
function zhVoices() { return speechSynthesis.getVoices().filter((v) => /^zh/i.test(v.lang)); }
function pickVoice() {
	const voices = zhVoices();
	const saved = recall(VOICE_KEY);
	return voices.find((v) => v.name === saved)
		|| voices.find((v) => /zh[-_]TW/i.test(v.lang) && /natural/i.test(v.name))
		|| voices.find((v) => /zh[-_]TW/i.test(v.lang))
		|| voices[0];
}
function englishVoice() { const v = speechSynthesis.getVoices(); return v.find((x) => /^en[-_]US/i.test(x.lang)) || v.find((x) => /^en/i.test(x.lang)); }
function speakable(text) { return text.replace(/→/g, "，到，").replace(/[（(]([A-D])[)）]/g, "$1，"); }
function speak(text, lang) {
	speechSynthesis.cancel();
	const en = lang === "en";
	const voice = en ? englishVoice() : pickVoice();
	const rate = Number(recall(RATE_KEY)) || 0.95;
	// Chrome cuts off long utterances, so queue one per sentence.
	for (const part of (en ? text : speakable(text)).split(en ? /(?<=[.?!\n])\s/ : /(?<=[。！？\n])/)) {
		if (!part.trim()) continue;
		const u = new SpeechSynthesisUtterance(part);
		if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = en ? "en-US" : "zh-TW"; }
		u.rate = rate;
		speechSynthesis.speak(u);
	}
}
function speakButton(text, lang) {
	const b = document.createElement("button");
	b.className = "speak"; b.type = "button"; b.textContent = "🔊 朗讀"; b.title = "朗讀";
	b.addEventListener("click", () => speak(text, lang));
	return b;
}

// ---------- tiny DOM helper ----------
function el(tag, attrs = {}, ...children) {
	const node = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs)) {
		if (k === "class") node.className = v;
		else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
		else node.setAttribute(k, v);
	}
	for (const c of children.flat()) if (c != null && c !== false) node.append(c instanceof Node ? c : String(c));
	return node;
}

// ---------- views ----------
function homeView() {
	const tested = new Set(history().filter((r) => !r.retry).map((r) => r.chapter));
	const head = el("tr", {}, el("th", {}, ""), GRADES.map((g) => el("th", {}, g)));
	const rows = SUBJECTS.map((s) => el("tr", {},
		el("th", { class: "subject" }, s.group ? el("span", { class: "group" }, s.group) : null, s.name),
		GRADES.map((g) => {
			const term = findTerm(s.name, g);
			if (!term) return el("td", {}, el("div", { class: "cell off" }, "尚未建立"));
			const done = term.chapters.filter((c) => tested.has(term.id + "-" + c.id)).length;
			return el("td", {}, el("a", { class: "cell on", href: termLink(term) },
				el("b", {}, `${term.publisher}版`), el("span", {}, `已測 ${done}／${term.chapters.length} 章`)));
		})));
	const anyOff = SUBJECTS.some((s) => GRADES.some((g) => !findTerm(s.name, g)));
	return [el("h1", {}, "選擇科目與年級"), anyOff ? el("p", { class: "muted" }, "灰色的格子還沒有建立內容。") : null,
		el("div", { class: "matrix-wrap" }, el("table", { class: "matrix" }, head, rows)), settingsCard()];
}

function termView(termId) {
	const term = STUDY.terms.find((t) => t.id === termId);
	if (!term) return notFound();
	const results = history();
	const parts = [el("h1", {}, termTitle(term)), el("p", { class: "muted" }, "先看「複習」重點，再做「測驗」。每章測驗都會記錄分數。")];
	if (term.note) parts.push(el("p", { class: "muted" }, term.note));
	for (const ch of term.chapters) {
		const key = term.id + "-" + ch.id;
		const mine = results.filter((r) => r.chapter === key && !r.retry);
		const latest = mine[mine.length - 1];
		const best = mine.reduce((m, r) => Math.max(m, r.score), -1);
		const scoreText = latest ? `最近 ${latest.score} 分・最高 ${best} 分・共做 ${mine.length} 次` : "尚未測驗";
		parts.push(el("div", { class: "card chapter" },
			el("div", { class: "name" }, el("b", {}, ch.title), el("div", { class: "score" }, scoreText)),
			el("a", { class: "btn secondary", href: `#/review/${key}` }, "複習"),
			el("a", { class: "btn", href: `#/test/${key}` }, `測驗（${ch.questions.length} 題）`)));
	}
	parts.push(el("div", { class: "actions" }, el("a", { class: "btn secondary", href: "#/" }, "回首頁")));
	return parts;
}

function settingsCard() {
	const voiceSelect = el("select", { onchange: (e) => store(VOICE_KEY, e.target.value) });
	const fill = () => {
		voiceSelect.replaceChildren();
		const current = pickVoice();
		const voices = zhVoices();
		if (!voices.length) voiceSelect.append(el("option", {}, "找不到中文語音"));
		for (const v of voices) {
			const o = el("option", { value: v.name }, `${v.name}（${v.lang}）`);
			if (current && v.name === current.name) o.selected = true;
			voiceSelect.append(o);
		}
	};
	fill();
	speechSynthesis.addEventListener("voiceschanged", fill);
	const rate = el("select", { onchange: (e) => store(RATE_KEY, e.target.value) });
	for (const [v, label] of [["0.8", "慢"], ["0.95", "正常"], ["1.1", "快"]]) {
		const o = el("option", { value: v }, label);
		if ((recall(RATE_KEY) || "0.95") === v) o.selected = true;
		rate.append(o);
	}
	return el("div", { class: "card" }, el("h2", {}, "朗讀設定"),
		el("div", { class: "settings" }, el("label", {}, "語音 ", voiceSelect), el("label", {}, "速度 ", rate),
			el("button", { type: "button", class: "secondary", onclick: () => speak("你好，這是朗讀測試。浮力等於物體排開液體的重量。") }, "試聽")));
}

function reviewView(key) {
	const found = findChapter(key);
	if (!found) return notFound();
	const { term, chapter } = found;
	const parts = [el("a", { class: "crumb", href: termLink(term) }, `← ${subjectLabel(term)}｜${term.name}`), el("h1", {}, chapter.title)];
	for (const block of chapter.review) {
		const spoken = block.heading + "。" + block.points.join("\n");
		parts.push(el("div", { class: "card" },
			el("h2", {}, block.heading, speakButton(spoken)),
			el("ul", { class: "points" }, block.points.map((p) => el("li", {}, p)))));
	}
	parts.push(el("div", { class: "actions" }, el("a", { class: "btn", href: `#/test/${key}` }, "開始測驗"), el("a", { class: "btn secondary", href: termLink(term) }, "回章節列表")));
	return parts;
}

function shuffled(list) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

let retryPlan = null; // { key, ids } — set by 「只練錯題」

function testView(key) {
	const found = findChapter(key);
	if (!found) return notFound();
	const { term, chapter } = found;
	const retry = retryPlan && retryPlan.key === key ? retryPlan : null;
	retryPlan = null;
	const pool = retry ? chapter.questions.filter((q) => retry.ids.includes(q.id)) : chapter.questions;
	const questions = shuffled(pool);
	const chosen = new Map();
	const submit = el("button", { type: "button", disabled: "" }, "交卷");
	const progress = el("span", { class: "muted" }, `已作答 0／${questions.length}`);
	const update = () => {
		progress.textContent = `已作答 ${chosen.size}／${questions.length}`;
		if (chosen.size === questions.length) submit.removeAttribute("disabled");
	};

	const cards = questions.map((q, n) => {
		const spoken = term.lang === "en" ? `Question ${n + 1}. ${q.q}\n` + q.options.map((o, i) => `${LETTERS[i]}. ${o}.`).join("\n") : `第${n + 1}題。${q.q}\n` + q.options.map((o, i) => `（${LETTERS[i]}）${o}。`).join("\n");
		const opts = q.options.map((text, i) => {
			const input = el("input", { type: "radio", name: q.id, value: String(i) });
			const label = el("label", { class: "opt" }, input, `（${LETTERS[i]}）${text}`);
			input.addEventListener("change", () => {
				chosen.set(q.id, i);
				label.parentElement.querySelectorAll(".opt").forEach((x) => x.classList.toggle("chosen", x === label));
				update();
			});
			return label;
		});
		return { q, node: el("div", { class: "card q" }, el("div", { class: "stem" }, `${n + 1}. ${q.q}`, speakButton(spoken, term.lang)), el("div", {}, opts)) };
	});

	submit.addEventListener("click", () => {
		let correct = 0;
		const bySection = {};
		const wrongIds = [];
		for (const { q, node } of cards) {
			const pick = chosen.get(q.id);
			const ok = pick === q.answer;
			if (ok) correct++; else wrongIds.push(q.id);
			const s = (bySection[q.section] ||= { right: 0, total: 0 });
			s.total++; if (ok) s.right++;
			node.classList.add("done");
			node.querySelectorAll("input").forEach((i) => i.setAttribute("disabled", ""));
			const labels = node.querySelectorAll(".opt");
			labels[q.answer].classList.add("correct");
			if (!ok) labels[pick].classList.add("wrong");
			node.querySelector(".stem").prepend(el("span", { class: "mark " + (ok ? "ok" : "no") }, ok ? "✓" : "✗"));
			const explainText = `正確答案（${LETTERS[q.answer]}）。${q.explain}`;
			node.append(el("div", { class: "explain" }, el("b", {}, `正確答案：(${LETTERS[q.answer]})　`), q.explain, speakButton(explainText)));
		}
		const score = Math.round((correct / cards.length) * 100);
		addResult({ chapter: key, title: chapter.title, date: new Date().toISOString(), score, correct, total: cards.length, wrong: wrongIds, retry: !!retry });
		submit.remove(); progress.remove();

		const sectionRows = Object.entries(bySection).sort(([a], [b]) => a.localeCompare(b, "zh-Hant", { numeric: true }))
			.map(([name, s]) => el("tr", {}, el("td", {}, name), el("td", {}, `${s.right}／${s.total}`), el("td", {}, s.right === s.total ? "✓" : "需加強")));
		const actions = el("div", { class: "actions" });
		if (wrongIds.length) actions.append(el("button", { type: "button", onclick: () => { retryPlan = { key, ids: wrongIds }; rerender(); } }, `只練錯題（${wrongIds.length} 題）`));
		actions.append(el("button", { type: "button", class: "secondary", onclick: () => rerender() }, "整份重做"),
			el("a", { class: "btn secondary", href: `#/review/${key}` }, "回去複習"), el("a", { class: "btn secondary", href: termLink(term) }, "回章節列表"));
		const streak = !retry && score === 100 ? perfectStreak() : 0;
		if (streak) actions.prepend(el("button", { type: "button", class: "egg", onclick: () => openKaleidoscope(streak) }, `✨ 連續 ${streak} 次滿分！`));
		const banner = el("div", { class: "card banner" },
			el("div", { class: "muted" }, retry ? "錯題練習結果（不計入章節分數）" : "測驗結果"),
			el("div", { class: "big" }, `${score} 分`),
			el("div", {}, `答對 ${correct}／${cards.length} 題`),
			el("table", { style: "margin-top:12px" }, el("tr", {}, el("th", {}, "小節"), el("th", {}, "答對"), el("th", {}, "")), sectionRows),
			actions);
		app.prepend(banner);
		window.scrollTo({ top: 0, behavior: "smooth" });
	});

	return [el("a", { class: "crumb", href: termLink(term) }, `← ${subjectLabel(term)}｜${term.name}`), el("h1", {}, chapter.title + (retry ? "：錯題練習" : "：測驗")),
		el("p", { class: "muted" }, "每題都選完才能交卷。題目順序每次會打亂。"),
		cards.map((c) => c.node), el("div", { class: "actions" }, submit, progress)];
}

function historyView() {
	const rows = history().slice().reverse().map((r) => el("tr", {},
		el("td", {}, new Date(r.date).toLocaleString("zh-TW", { dateStyle: "short", timeStyle: "short" })),
		el("td", {}, r.title + (r.retry ? "（錯題練習）" : "")), el("td", {}, `${r.score} 分`), el("td", {}, `${r.correct}／${r.total}`)));
	const icons = savedKaleidos().slice().reverse().map((k) => kaleidoIcon(k, 64));
	return [el("h1", {}, "成績紀錄"),
		...(icons.length ? [el("div", { class: "card" }, el("h2", {}, "萬花筒收藏"), el("div", { class: "kaleido-gallery" }, icons))] : []),
		rows.length ? el("div", { class: "card" }, el("table", {}, el("tr", {}, el("th", {}, "時間"), el("th", {}, "章節"), el("th", {}, "分數"), el("th", {}, "答對")), rows))
			: el("p", { class: "muted" }, "還沒有測驗紀錄。"),
		el("p", { class: "muted" }, "紀錄只存在這台電腦的這個瀏覽器裡。")];
}

function notFound() { return [el("h1", {}, "找不到這個頁面"), el("a", { class: "btn", href: "#/" }, "回首頁")]; }

// ---------- scratchpad (數學、自然 的複習與測驗頁) ----------
const PAD_SUBJECTS = ["數學", "自然"];
const pad = (() => {
	const canvas = el("canvas");
	const ctx = canvas.getContext("2d");
	let strokes = [], current = null, pointer = null;
	function pen() { ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = getComputedStyle(document.body).color; }
	function redraw() {
		ctx.clearRect(0, 0, canvas.width, canvas.height); pen();
		for (const s of strokes) { ctx.beginPath(); s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (s.length === 1) ctx.lineTo(s[0][0] + 0.1, s[0][1]); ctx.stroke(); }
	}
	function resize() { const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); redraw(); }
	function point(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
	canvas.addEventListener("pointerdown", (e) => { if (pointer !== null) return; pointer = e.pointerId; canvas.setPointerCapture(e.pointerId); current = [point(e)]; strokes.push(current); redraw(); });
	canvas.addEventListener("pointermove", (e) => {
		if (e.pointerId !== pointer) return;
		for (const ev of e.getCoalescedEvents ? e.getCoalescedEvents() : [e]) { const p = point(ev), q = current[current.length - 1]; current.push(p); ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); }
	});
	const end = (e) => { if (e.pointerId === pointer) { pointer = null; current = null; } };
	canvas.addEventListener("pointerup", end);
	canvas.addEventListener("pointercancel", end);

	const isOpen = () => document.body.classList.contains("pad-open");
	function setOpen(open) { document.body.classList.toggle("pad-open", open); if (open) resize(); }
	const panel = el("div", { class: "pad" },
		el("div", { class: "pad-bar" }, el("span", { class: "muted" }, "草稿"),
			el("button", { type: "button", class: "secondary", onclick: () => { strokes.pop(); redraw(); } }, "↶ 復原"),
			el("button", { type: "button", class: "secondary", onclick: () => { strokes = []; redraw(); } }, "清除"),
			el("button", { type: "button", onclick: () => setOpen(false) }, "收起")),
		canvas);
	const tab = el("button", { type: "button", class: "pad-tab", onclick: () => setOpen(true) }, "✏️ 草稿");
	document.body.append(panel, tab);
	window.addEventListener("resize", () => { if (isOpen()) resize(); });
	return { show(on) { strokes = []; document.body.classList.toggle("pad-on", on); if (!on) setOpen(false); else if (isOpen()) redraw(); } };
})();
// ---------- 彩蛋：連續滿分萬花筒 ----------
// 連續滿分次數（不含錯題練習）：1 次 → 3 份，2 次 → 4 份，3 次 → 5 份，4 次以上 → 6 份
function perfectStreak() { let n = 0; for (const r of history().slice().reverse()) { if (r.retry) continue; if (r.score !== 100) break; n++; } return n; }
function streakFolds(streak) { return Math.min(6, streak + 2); }
const KALEIDO_KEY = "studyplan.kaleido.v1";
const KALEIDO_INK = 3; // 一筆的長度上限：3 個半徑
const KALEIDO_WIDTH = 3.5, KALEIDO_TAPER = 0.25; // 中段線寬（px）；頭尾在 0.25 個半徑內由細變粗
let closeKaleidoscope = null;
function savedKaleidos() { try { return JSON.parse(recall(KALEIDO_KEY)) || []; } catch { return []; } }

// 畫萬花筒：shape = { folds, total, pts: [{ x, y, s }] }，座標與長度 s 都以半徑為單位、以中心為原點；lineWidth 是中段線寬（px）
function paintKaleido(ctx, shape, cx, cy, R, lineWidth) {
	const { folds, total, pts } = shape;
	const taper = Math.max(1e-6, Math.min(KALEIDO_TAPER, total / 2));
	const width = (p) => lineWidth * Math.max(0.15, Math.min(1, p.s / taper, (total - p.s) / taper));
	const xy = (p) => [p.x * R, p.y * R];
	const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
	ctx.lineCap = "round";
	for (let k = 0; k < folds; k++) {
		ctx.save(); ctx.translate(cx, cy); ctx.rotate((2 * Math.PI * k) / folds);
		if (pts.length === 2) { ctx.lineWidth = width(pts[1]); ctx.beginPath(); ctx.moveTo(...xy(pts[0])); ctx.lineTo(...xy(pts[1])); ctx.stroke(); }
		for (let i = 1; i < pts.length - 1; i++) {
			const from = i === 1 ? pts[0] : mid(pts[i - 1], pts[i]), to = i === pts.length - 2 ? pts[i + 1] : mid(pts[i], pts[i + 1]);
			ctx.lineWidth = width(pts[i]); ctx.beginPath(); ctx.moveTo(...xy(from)); ctx.quadraticCurveTo(...xy(pts[i]), ...xy(to)); ctx.stroke();
		}
		ctx.restore();
	}
}
function kaleidoIcon(shape, size) {
	const canvas = el("canvas", { class: "kaleido-icon", title: `連續 ${shape.streak} 次滿分・${new Date(shape.date).toLocaleDateString("zh-TW")}` });
	const dpr = window.devicePixelRatio || 1, ctx = canvas.getContext("2d");
	canvas.width = canvas.height = size * dpr; canvas.style.width = canvas.style.height = `${size}px`; ctx.scale(dpr, dpr);
	ctx.strokeStyle = getComputedStyle(document.body).color;
	paintKaleido(ctx, shape, size / 2, size / 2, size / 2 - 3, 1.3);
	return canvas;
}

function openKaleidoscope(streak, keep = true) {
	if (closeKaleidoscope) closeKaleidoscope();
	const folds = streakFolds(streak);
	const canvas = el("canvas");
	const ctx = canvas.getContext("2d");
	const inkFill = el("div");
	const hint = el("p", { class: "muted" }, `只有一筆！畫出的線會繞中心複製 ${folds} 份。`);
	let pts = [], used = 0, done = false, pointer = null, G = { cx: 0, cy: 0, R: 0 };

	function draw() {
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (!done) {
			ctx.save(); ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue("--line"); ctx.lineWidth = 2; ctx.setLineDash([6, 8]);
			ctx.beginPath(); ctx.arc(G.cx, G.cy, G.R, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
		}
		ctx.strokeStyle = getComputedStyle(document.body).color;
		paintKaleido(ctx, { folds, total: used, pts }, G.cx, G.cy, G.R, KALEIDO_WIDTH);
		inkFill.style.width = `${Math.max(0, 100 - (used / KALEIDO_INK) * 100)}%`;
	}
	function resize() {
		const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
		canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		G = { cx: r.width / 2, cy: r.height / 2, R: Math.min(r.width, r.height) / 2 - 12 };
		draw();
	}
	function restart(message) { pointer = null; pts = []; used = 0; hint.textContent = message; draw(); }
	// 完成：存進收藏（測試連結不存），放大淡出（ease-out），然後關閉
	function finish() {
		done = true; draw();
		const round = (v) => Math.round(v * 1000) / 1000;
		const list = savedKaleidos();
		if (keep) list.push({ date: new Date().toISOString(), streak, folds, total: round(used), pts: pts.map((p) => ({ x: round(p.x), y: round(p.y), s: round(p.s) })) });
		store(KALEIDO_KEY, JSON.stringify(list));
		const anim = canvas.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.3)", opacity: 0 }], { duration: 1200, easing: "ease-out", fill: "forwards" });
		anim.onfinish = () => { if (closeKaleidoscope) closeKaleidoscope(); };
	}
	function at(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - G.cx) / G.R, y: (e.clientY - r.top - G.cy) / G.R }; }
	const outside = (p) => Math.hypot(p.x, p.y) > 1;
	canvas.addEventListener("pointerdown", (e) => {
		if (done || pointer !== null) return;
		const p = at(e);
		if (outside(p)) { hint.textContent = "要從圓圈裡面開始畫喔！"; return; }
		pointer = e.pointerId; canvas.setPointerCapture(e.pointerId);
		pts = [{ ...p, s: 0 }]; used = 0; draw();
	});
	canvas.addEventListener("pointermove", (e) => {
		if (e.pointerId !== pointer || done) return;
		for (const ev of e.getCoalescedEvents ? e.getCoalescedEvents() : [e]) {
			const raw = at(ev), last = pts[pts.length - 1];
			if (outside(raw)) { restart("畫出圓圈了，再畫一次！"); return; }
			const p = { x: last.x + (raw.x - last.x) * 0.5, y: last.y + (raw.y - last.y) * 0.5 }; // 平滑手指抖動
			const d = Math.hypot(p.x - last.x, p.y - last.y);
			if (d * G.R < 1.5) continue;
			used += d; p.s = used; pts.push(p);
			if (used >= KALEIDO_INK) { pointer = null; finish(); return; }
		}
		draw();
	});
	const end = (e) => { if (e.pointerId === pointer) { pointer = null; if (pts.length > 1) finish(); else { pts = []; draw(); } } };
	canvas.addEventListener("pointerup", end);
	canvas.addEventListener("pointercancel", end);

	const overlay = el("div", { class: "kaleido" },
		el("div", { class: "kaleido-bar" }, el("b", {}, `✨ 連續 ${streak} 次滿分！`), el("button", { type: "button", onclick: () => closeKaleidoscope() }, "關閉")),
		el("div", { class: "kaleido-tools" }, el("div", { class: "ink", title: "墨水" }, inkFill)),
		hint, canvas);
	document.body.append(overlay);
	window.addEventListener("resize", resize);
	closeKaleidoscope = () => { overlay.remove(); window.removeEventListener("resize", resize); closeKaleidoscope = null; };
	resize();
}


// ---------- router ----------
function rerender() {
	speechSynthesis.cancel();
	if (closeKaleidoscope) closeKaleidoscope();
	const [, view, key] = location.hash.split("/");
	if (view === "kaleido") setTimeout(() => openKaleidoscope(Number(key) || 1, false)); // 測試用：#/kaleido/連續次數（不存進收藏）
	const found = (view === "review" || view === "test") && findChapter(key);
	pad.show(!!found && PAD_SUBJECTS.includes(found.term.subject));
	const content = view === "term" ? termView(key) : view === "review" ? reviewView(key) : view === "test" ? testView(key) : view === "history" ? historyView() : homeView();
	app.replaceChildren(...[content].flat(2));
	window.scrollTo(0, 0);
}
window.addEventListener("hashchange", rerender);
rerender();
