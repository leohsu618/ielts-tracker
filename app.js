(function () {
  const DATA = window.IELTS_DATA;
  const STORAGE_KEY = "ielts_75_tracker_v1";

  const defaultState = {
    checkedTasks: {},     // { "d1-t0": true }
    checkedVideos: {},    // { "L01": true }
    memos: {},            // { "2026-12-26": "..." }
    scores: [],           // [{ id, date, label, l, r, w, s, note }]
    dark: false,
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      return { ...structuredClone(defaultState), ...JSON.parse(raw) };
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  let state = loadState();
  if (state.dark) document.body.classList.add("dark");

  // Index days by date string
  const dayByDate = new Map();
  DATA.days.forEach((d) => dayByDate.set(d.date, d));

  // Build video code -> search URL lookup
  const videoUrlMap = {};
  Object.values(DATA.videos).flat().forEach((v) => {
    videoUrlMap[v.code] = v;
  });

  // Determine initial selected date (today if in range, else Day 1 = 2026-12-26)
  function localIso(dt) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const todayIso = localIso(new Date());
  let selectedDate = dayByDate.has(todayIso) ? todayIso : DATA.meta.startDate;
  let viewYear = Number(selectedDate.slice(0, 4));
  let viewMonth = Number(selectedDate.slice(5, 7)) - 1; // 0-indexed

  // Allowed month range: 2026-12 to 2027-12
  const MIN_YM = 2026 * 12 + 11;
  const MAX_YM = 2027 * 12 + 11;

  // Toast helper
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
  }

  // IELTS official rounding (e.g., 7.25 -> 7.5, 7.75 -> 8.0)
  function roundIelts(avg) {
    return Math.round(avg * 2) / 2;
  }

  // Compute day progress
  function dayProgress(day) {
    let done = 0;
    let doneMin = 0;
    day.tasks.forEach((t) => {
      if (state.checkedTasks[t.id]) {
        done += 1;
        doneMin += t.minutes;
      }
    });
    return {
      done,
      total: day.tasks.length,
      doneMin,
      totalMin: day.totalMinutes,
      status: done === 0 ? "none" : done === day.tasks.length ? "done" : "partial",
    };
  }

  // Sync video checkbox <-> day task containing videoCodes
  function toggleVideoSync(code, isChecked) {
    if (isChecked) state.checkedVideos[code] = true;
    else delete state.checkedVideos[code];
  }

  // ---------- Render Stats ----------
  function renderStats() {
    let doneDays = 0;
    let totalDoneMin = 0;
    let totalDoneTasks = 0;
    DATA.days.forEach((day) => {
      const p = dayProgress(day);
      if (p.status === "done") doneDays += 1;
      totalDoneMin += p.doneMin;
      totalDoneTasks += p.done;
    });

    // Streak: count consecutive completed days ending at latest completed or today/selected
    let streak = 0;
    const activeIdx = DATA.days.findIndex((d) => d.date === (dayByDate.has(todayIso) ? todayIso : DATA.meta.startDate));
    let i = activeIdx;
    // If today isn't completed yet, allow streak ending yesterday
    if (i >= 0 && dayProgress(DATA.days[i]).status !== "done") i -= 1;
    while (i >= 0 && dayProgress(DATA.days[i]).status === "done") {
      streak += 1;
      i -= 1;
    }

    const doneVideos = Object.keys(state.checkedVideos).filter((k) => state.checkedVideos[k]).length;

    // Countdown to first exam 2027-10-16
    const now = new Date();
    const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const examDt = new Date(2027, 9, 16);
    const diffDays = Math.ceil((examDt - todayZero) / (1000 * 60 * 60 * 24));

    document.getElementById("statDoneDays").textContent = doneDays;
    document.getElementById("barDoneDays").style.width = `${(doneDays / 365) * 100}%`;
    document.getElementById("statHours").textContent = (totalDoneMin / 60).toFixed(1);
    document.getElementById("statTasksCount").textContent = `${totalDoneTasks} 项任务已勾`;
    document.getElementById("statStreak").textContent = streak;
    document.getElementById("statVideos").textContent = doneVideos;
    document.getElementById("barVideos").style.width = `${(doneVideos / 68) * 100}%`;
    document.getElementById("statCountdown").textContent = diffDays > 0 ? diffDays : 0;
  }

  // ---------- Render Calendar ----------
  function renderCalendar() {
    document.getElementById("calMonthTitle").textContent = `${viewYear}年${String(viewMonth + 1).padStart(2, "0")}月`;
    const curYM = viewYear * 12 + viewMonth;
    document.getElementById("btnPrevMonth").disabled = curYM <= MIN_YM;
    document.getElementById("btnNextMonth").disabled = curYM >= MAX_YM;

    const grid = document.getElementById("calGrid");
    grid.innerHTML = "";

    const firstDay = new Date(viewYear, viewMonth, 1);
    // Monday=0 .. Sunday=6
    const leadEmpty = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    for (let e = 0; e < leadEmpty; e++) {
      const div = document.createElement("div");
      div.className = "cal-cell empty";
      grid.appendChild(div);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dayObj = dayByDate.get(iso);
      const cell = document.createElement("div");
      cell.className = "cal-cell";

      if (!dayObj) {
        cell.classList.add("out-range");
        cell.innerHTML = `<div class="cal-cell-top"><span class="cal-num">${d}</span></div>`;
        grid.appendChild(cell);
        continue;
      }

      const p = dayProgress(dayObj);
      if (dayObj.isSunday) cell.classList.add("sunday");
      if (p.status === "done") cell.classList.add("done");
      else if (p.status === "partial") cell.classList.add("partial");
      if (iso === selectedDate) cell.classList.add("selected");

      let badgeHtml = "";
      if (dayObj.milestone === "exam") badgeHtml = `<span class="cal-marker mk-exam">★ 首考</span>`;
      else if (dayObj.milestone === "mock") badgeHtml = `<span class="cal-marker mk-mock">模考</span>`;
      else if (dayObj.milestone === "speaking") badgeHtml = `<span class="cal-marker mk-speak">口语启动</span>`;
      else if (dayObj.milestone === "newbank") badgeHtml = `<span class="cal-marker mk-speak">新题库</span>`;
      else if (dayObj.milestone === "start") badgeHtml = `<span class="cal-marker mk-start">启程</span>`;
      else if (dayObj.milestone === "finish") badgeHtml = `<span class="cal-marker mk-start">收官</span>`;

      cell.innerHTML = `
        <div>
          <div class="cal-cell-top">
            <span class="cal-num">${d}</span>
            <span class="cal-day-tag">D${dayObj.day}</span>
          </div>
          ${badgeHtml}
        </div>
        <div class="cal-prog">${p.status === "done" ? `✓ ${p.total}/${p.total}` : `${p.done}/${p.total}`}</div>
      `;
      cell.addEventListener("click", () => {
        selectedDate = iso;
        renderCalendar();
        renderDayPanel();
      });
      grid.appendChild(cell);
    }
  }

  // ---------- Render Selected Day Panel ----------
  function renderDayPanel() {
    const dayObj = dayByDate.get(selectedDate);
    if (!dayObj) return;
    const p = dayProgress(dayObj);

    document.getElementById("dpPhase").textContent = dayObj.phase;
    document.getElementById("dpDate").textContent = `${dayObj.date} (${dayObj.weekday})`;
    document.getElementById("dpTitle").textContent = `Day ${dayObj.day}`;

    const msEl = document.getElementById("dpMilestone");
    const msMap = {
      start: "🚀 正式开练",
      speaking: "🗣 口语启动",
      newbank: "🆕 9月新题库",
      mock: "📝 全真模考",
      exam: "★ 建议首考日",
      finish: "🎉 满一年收官",
    };
    if (dayObj.milestone && msMap[dayObj.milestone]) {
      msEl.textContent = msMap[dayObj.milestone];
      msEl.hidden = false;
    } else {
      msEl.hidden = true;
    }

    document.getElementById("dpProgressText").textContent = `${p.done} / ${p.total} 项完成`;
    document.getElementById("dpMinutesText").textContent = `${p.doneMin} / ${p.totalMin} 分钟`;
    document.getElementById("dpProgressBar").style.width = `${p.total ? (p.done / p.total) * 100 : 0}%`;

    const noteEl = document.getElementById("dpNoteBanner");
    if (dayObj.note) {
      noteEl.textContent = `💡 ${dayObj.note}`;
      noteEl.hidden = false;
    } else {
      noteEl.hidden = true;
    }

    const listEl = document.getElementById("taskList");
    listEl.innerHTML = "";
    dayObj.tasks.forEach((t) => {
      const checked = !!state.checkedTasks[t.id];
      const li = document.createElement("li");
      li.className = `task-item${checked ? " checked" : ""}`;

      // Optional smart links
      let linksHtml = "";
      if (t.content.includes("idictation") || t.label.includes("idictation") || t.cat === "listening") {
        linksHtml += `<a class="link-chip" href="${DATA.meta.idictationUrl}" target="_blank" rel="noopener">🎧 去 idictation.cn</a>`;
      }
      if (t.content.includes("王陆") || t.content.includes("语料库")) {
        let wlUrl = "https://www.bilibili.com/video/BV1sqTX6VEDb/";
        let wlLabel = "王陆语料库音频";
        if (t.content.includes("Ch3")) {
          wlUrl = "https://www.bilibili.com/video/BV1sqTX6VEDb/?p=23";
          wlLabel = "王陆语料库 Ch3";
        } else if (t.content.includes("Ch4")) {
          wlUrl = "https://www.bilibili.com/video/BV1sqTX6VEDb/?p=19";
          wlLabel = "王陆语料库 Ch4";
        } else if (t.content.includes("Ch5")) {
          wlUrl = "https://www.bilibili.com/video/BV1sqTX6VEDb/?p=6";
          wlLabel = "王陆语料库 Ch5";
        } else if (t.content.includes("Ch11")) {
          wlUrl = "https://www.bilibili.com/video/BV1sqTX6VEDb/?p=1";
          wlLabel = "王陆语料库 Ch11";
        }
        linksHtml += `<a class="link-chip bili" href="${wlUrl}" target="_blank" rel="noopener" title="王陆《雅思王听力真题语料库》直达音频">▶ 直达 ${wlLabel}</a>`;
      }
      if (t.videoCodes && t.videoCodes.length > 0) {
        t.videoCodes.forEach((code) => {
          const v = videoUrlMap[code];
          if (v) {
            linksHtml += `<a class="link-chip bili" href="${v.url}" target="_blank" rel="noopener" title="${escapeHtml(v.source || v.title)}">▶ 直达 ${code}（${escapeHtml(v.source || "B站视频")}）</a>`;
          }
        });
      } else if (t.cat === "video") {
        let directUrl = "https://www.bilibili.com/video/BV16EK3zhEGM/?p=44";
        let directLabel = "Simon 评分标准";
        if (t.content.includes("听力") || t.content.includes("地图") || t.content.includes("配对")) {
          directUrl = "https://www.bilibili.com/video/BV1Pp4y167sM/";
          directLabel = "听力地图/配对精讲";
        } else if (t.content.includes("阅读") || t.content.includes("TFNG") || t.content.includes("Heading")) {
          directUrl = "https://www.bilibili.com/video/BV1BD4y1u7yF/";
          directLabel = "刘洪波 TFNG 精讲";
        }
        linksHtml += `<a class="link-chip bili" href="${directUrl}" target="_blank" rel="noopener">▶ 直达 ${directLabel}</a>`;
      }

      li.innerHTML = `
        <input type="checkbox" class="task-check" ${checked ? "checked" : ""} />
        <div class="task-body">
          <div class="task-meta">
            <span class="cat-tag cat-${t.cat}">${escapeHtml(t.label)}</span>
            <span class="task-min">${t.minutes} 分钟</span>
          </div>
          <div class="task-content">${escapeHtml(t.content)}</div>
          ${linksHtml ? `<div class="task-links">${linksHtml}</div>` : ""}
        </div>
      `;

      const cb = li.querySelector(".task-check");
      cb.addEventListener("change", () => {
        if (cb.checked) state.checkedTasks[t.id] = true;
        else delete state.checkedTasks[t.id];
        if (t.videoCodes && t.videoCodes.length) {
          t.videoCodes.forEach((code) => toggleVideoSync(code, cb.checked));
        }
        saveState();
        renderAllDynamic();
      });

      listEl.appendChild(li);
    });

    const memoEl = document.getElementById("dayMemo");
    memoEl.value = state.memos[selectedDate] || "";

    document.getElementById("btnDayPrev").disabled = dayObj.day <= 1;
    document.getElementById("btnDayNext").disabled = dayObj.day >= 365;
  }

  function jumpToDate(iso) {
    if (!dayByDate.has(iso)) return;
    selectedDate = iso;
    viewYear = Number(iso.slice(0, 4));
    viewMonth = Number(iso.slice(5, 7)) - 1;
    renderCalendar();
    renderDayPanel();
  }

  // ---------- Render Courses & Videos ----------
  let activeCourseFilter = "all";
  function renderCourses() {
    const grid = document.getElementById("courseGrid");
    grid.innerHTML = "";
    DATA.courses
      .filter((c) => activeCourseFilter === "all" || c.cat === activeCourseFilter)
      .forEach((c) => {
        const card = document.createElement("div");
        card.className = "course-card";
        card.innerHTML = `
          <div>
            <div class="course-top">
              <span class="cat-tag cat-${c.cat}">${escapeHtml(c.tag)}</span>
              <span class="task-min">${escapeHtml(c.teacher)}</span>
            </div>
            <h3>${escapeHtml(c.title)}</h3>
            <p class="course-desc">${escapeHtml(c.desc)}</p>
            <div class="course-when">🕒 推荐时段：${escapeHtml(c.when)}</div>
          </div>
          <div class="course-foot">
            <span class="stat-hint">BV号：${escapeHtml(c.keyword)}</span>
            <a class="btn btn-sm btn-bili" href="${c.url}" target="_blank" rel="noopener">▶ 打开视频</a>
          </div>
        `;
        grid.appendChild(card);
      });
  }

  function renderVideos() {
    const wrap = document.getElementById("videoGroups");
    wrap.innerHTML = "";
    const meta = [
      ["listening", "🎧 听力技巧（L01–L18）"],
      ["reading", "📖 阅读技巧（R01–R16）"],
      ["writing", "✍️ 写作技巧（W01–W22）"],
      ["speaking", "🗣 口语技巧（S01–S12 · 第241天起）"],
    ];
    meta.forEach(([key, title]) => {
      const list = DATA.videos[key];
      const doneCount = list.filter((v) => state.checkedVideos[v.code]).length;
      const card = document.createElement("div");
      card.className = "video-group-card";
      card.innerHTML = `
        <div class="video-group-head">
          <h3>${title}</h3>
          <span class="pill pill-phase">${doneCount}/${list.length}</span>
        </div>
        <ul class="vg-list"></ul>
      `;
      const ul = card.querySelector(".vg-list");
      list.forEach((v) => {
        const isDone = !!state.checkedVideos[v.code];
        const li = document.createElement("li");
        li.className = `vg-item${isDone ? " done" : ""}`;
        li.innerHTML = `
          <input type="checkbox" ${isDone ? "checked" : ""} />
          <span><strong>${v.code}</strong> ${escapeHtml(v.title)}${v.source ? `<br><small style="color:var(--text-muted)">${escapeHtml(v.source)}</small>` : ""}</span>
          <a href="${v.url}" target="_blank" rel="noopener" title="${escapeHtml(v.source || "")}">直达 ↗</a>
        `;
        const cb = li.querySelector("input");
        cb.addEventListener("change", () => {
          toggleVideoSync(v.code, cb.checked);
          saveState();
          renderStats();
          renderVideos();
        });
        ul.appendChild(li);
      });
      wrap.appendChild(card);
    });
  }

  // ---------- Render Tips & Calculator ----------
  function renderTips() {
    const grid = document.getElementById("tipsGrid");
    grid.innerHTML = "";
    DATA.tips.forEach((t) => {
      const card = document.createElement("div");
      card.className = "tip-card";
      card.innerHTML = `
        <span class="cat-tag cat-${t.cat}">${escapeHtml(t.badge)}</span>
        <h3>${escapeHtml(t.title)}</h3>
        <ul>${t.points.map((pt) => `<li>${formatBold(escapeHtml(pt))}</li>`).join("")}</ul>
      `;
      grid.appendChild(card);
    });
  }

  function updateCalc() {
    const l = parseFloat(document.getElementById("rangeL").value);
    const r = parseFloat(document.getElementById("rangeR").value);
    const w = parseFloat(document.getElementById("rangeW").value);
    const s = parseFloat(document.getElementById("rangeS").value);
    document.getElementById("valL").textContent = l.toFixed(1);
    document.getElementById("valR").textContent = r.toFixed(1);
    document.getElementById("valW").textContent = w.toFixed(1);
    document.getElementById("valS").textContent = s.toFixed(1);
    const sum = l + r + w + s;
    const avg = sum / 4;
    const overall = roundIelts(avg);
    document.getElementById("calcOverall").textContent = overall.toFixed(1);
    const gap = 29.0 - sum;
    document.getElementById("calcMeta").textContent =
      gap <= 0
        ? `总分 ${sum.toFixed(1)} · 均分 ${avg.toFixed(2)} ✓ 已达 7.5 门槛`
        : `总分 ${sum.toFixed(1)} · 均分 ${avg.toFixed(2)} · 距 7.5 还差 ${gap.toFixed(1)} 分`;
  }

  // ---------- Render Scores & Monthly Progress ----------
  function renderScores() {
    const tbody = document.getElementById("scoreTbody");
    tbody.innerHTML = "";
    const sorted = [...state.scores].sort((a, b) => a.date.localeCompare(b.date));

    if (sorted.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:24px;">还没有成绩记录，快把你刚刚【剑 4 Test 1】的摸底分填在上方吧！</td></tr>`;
    } else {
      sorted.forEach((sc) => {
        const hasAll = [sc.l, sc.r, sc.w, sc.s].every((v) => v !== null && v !== "" && !isNaN(v));
        const overall = hasAll ? roundIelts((Number(sc.l) + Number(sc.r) + Number(sc.w) + Number(sc.s)) / 4).toFixed(1) : "—";
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>${escapeHtml(sc.date)}</td>
          <td><strong>${escapeHtml(sc.label)}</strong></td>
          <td>${fmtScore(sc.l)}</td>
          <td>${fmtScore(sc.r)}</td>
          <td>${fmtScore(sc.w)}</td>
          <td>${fmtScore(sc.s)}</td>
          <td><strong style="color:var(--primary)">${overall}</strong></td>
          <td style="white-space:normal;max-width:240px;">${escapeHtml(sc.note || "")}</td>
          <td><button class="btn btn-sm btn-ghost-danger" data-del="${sc.id}">删除</button></td>
        `;
        tr.querySelector("[data-del]").addEventListener("click", () => {
          state.scores = state.scores.filter((x) => x.id !== sc.id);
          saveState();
          renderScores();
          showToast("已删除该条成绩");
        });
        tbody.appendChild(tr);
      });
    }

    renderScoreChart(sorted);
    renderMonthlyBars();
  }

  function fmtScore(v) {
    return v === null || v === "" || isNaN(v) ? "—" : Number(v).toFixed(1);
  }

  function renderScoreChart(sorted) {
    const box = document.getElementById("scoreChart");
    if (sorted.length < 2) {
      box.innerHTML = sorted.length === 0
        ? "录入至少 2 次成绩后自动生成趋势折线图"
        : "再录入 1 次成绩即可看到进步曲线 📈";
      return;
    }
    const W = 540, H = 200, padL = 34, padR = 16, padT = 18, padB = 28;
    const minY = 3.0, maxY = 9.0;
    const xStep = (W - padL - padR) / (sorted.length - 1);
    const yPos = (v) => padT + ((maxY - v) / (maxY - minY)) * (H - padT - padB);

    let gridSvg = "";
    for (let y = 3; y <= 9; y += 1.5) {
      const py = yPos(y);
      gridSvg += `<line x1="${padL}" y1="${py}" x2="${W - padR}" y2="${py}" stroke="var(--border)" stroke-dasharray="${y === 7.5 ? '4,3' : '0'}" />`;
      gridSvg += `<text x="${padL - 6}" y="${py + 4}" text-anchor="end" font-size="10" fill="var(--text-muted)">${y}</text>`;
    }

    function seriesPath(getter, color) {
      const pts = [];
      sorted.forEach((sc, idx) => {
        const val = getter(sc);
        if (val !== null && val !== "" && !isNaN(val)) {
          pts.push([padL + idx * xStep, yPos(Number(val)), Number(val)]);
        }
      });
      if (pts.length === 0) return "";
      const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
      const dots = pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.5" fill="${color}"><title>${p[2]}</title></circle>`).join("");
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />${dots}`;
    }

    const xLabels = sorted.map((sc, i) => {
      if (sorted.length > 8 && i % 2 === 1 && i !== sorted.length - 1) return "";
      const px = padL + i * xStep;
      return `<text x="${px}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--text-muted)">${sc.date.slice(5)}</text>`;
    }).join("");

    const pathL = seriesPath((s) => s.l, "var(--blue)");
    const pathR = seriesPath((s) => s.r, "var(--emerald)");
    const pathO = seriesPath((s) => {
      const ok = [s.l, s.r, s.w, s.s].every((v) => v !== null && v !== "" && !isNaN(v));
      return ok ? roundIelts((Number(s.l) + Number(s.r) + Number(s.w) + Number(s.s)) / 4) : null;
    }, "var(--primary)");

    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%">${gridSvg}${xLabels}${pathL}${pathR}${pathO}</svg>`;
  }

  function renderMonthlyBars() {
    const wrap = document.getElementById("monthlyBars");
    wrap.innerHTML = "";
    const byMonth = {};
    DATA.days.forEach((d) => {
      const k = d.date.slice(0, 7);
      if (!byMonth[k]) byMonth[k] = { done: 0, total: 0, firstDate: d.date };
      byMonth[k].total += 1;
      if (dayProgress(d).status === "done") byMonth[k].done += 1;
    });
    Object.entries(byMonth).forEach(([ym, info]) => {
      const pct = Math.round((info.done / info.total) * 100);
      const item = document.createElement("div");
      item.className = "mb-item";
      item.innerHTML = `
        <div class="mb-top"><span>${ym.replace("-", "年")}月</span><span>${info.done}/${info.total} (${pct}%)</span></div>
        <div class="mini-bar"><div class="mini-bar-fill" style="width:${pct}%"></div></div>
      `;
      item.addEventListener("click", () => {
        switchTab("calendar");
        jumpToDate(info.firstDate);
      });
      wrap.appendChild(item);
    });
  }

  // ---------- Helpers ----------
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function formatBold(s) {
    return s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }

  function renderAllDynamic() {
    renderStats();
    renderCalendar();
    renderDayPanel();
    renderVideos();
    renderMonthlyBars();
  }

  function switchTab(name) {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${name}`));
    if (name === "scores") renderScores();
  }

  // ---------- Event Wiring ----------
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.getElementById("btnPrevMonth").addEventListener("click", () => {
    if (viewYear * 12 + viewMonth <= MIN_YM) return;
    viewMonth -= 1;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    renderCalendar();
  });
  document.getElementById("btnNextMonth").addEventListener("click", () => {
    if (viewYear * 12 + viewMonth >= MAX_YM) return;
    viewMonth += 1;
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderCalendar();
  });
  document.getElementById("btnJumpToday").addEventListener("click", () => {
    jumpToDate(dayByDate.has(todayIso) ? todayIso : DATA.meta.startDate);
  });
  document.getElementById("btnJumpNextUndone").addEventListener("click", () => {
    const next = DATA.days.find((d) => dayProgress(d).status !== "done");
    if (next) jumpToDate(next.date);
    else showToast("🎉 太牛了！365 天全部完成！");
  });
  document.getElementById("btnDayPrev").addEventListener("click", () => {
    const cur = dayByDate.get(selectedDate);
    if (cur && cur.day > 1) jumpToDate(DATA.days[cur.day - 2].date);
  });
  document.getElementById("btnDayNext").addEventListener("click", () => {
    const cur = dayByDate.get(selectedDate);
    if (cur && cur.day < 365) jumpToDate(DATA.days[cur.day].date);
  });

  document.getElementById("btnMarkAll").addEventListener("click", () => {
    const dayObj = dayByDate.get(selectedDate);
    dayObj.tasks.forEach((t) => {
      state.checkedTasks[t.id] = true;
      (t.videoCodes || []).forEach((code) => toggleVideoSync(code, true));
    });
    saveState();
    renderAllDynamic();
    showToast(`✓ Day ${dayObj.day} 全部打卡完成！`);
  });
  document.getElementById("btnClearDay").addEventListener("click", () => {
    const dayObj = dayByDate.get(selectedDate);
    dayObj.tasks.forEach((t) => {
      delete state.checkedTasks[t.id];
      (t.videoCodes || []).forEach((code) => toggleVideoSync(code, false));
    });
    saveState();
    renderAllDynamic();
    showToast(`已重置 Day ${dayObj.day}`);
  });

  let memoTimer = null;
  document.getElementById("dayMemo").addEventListener("input", (e) => {
    state.memos[selectedDate] = e.target.value;
    clearTimeout(memoTimer);
    memoTimer = setTimeout(saveState, 250);
  });

  document.querySelectorAll("#courseFilters .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#courseFilters .chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      activeCourseFilter = chip.dataset.cat;
      renderCourses();
    });
  });

  ["rangeL", "rangeR", "rangeW", "rangeS"].forEach((id) => {
    document.getElementById(id).addEventListener("input", updateCalc);
  });

  document.getElementById("sfDate").value = localIso(new Date());
  document.getElementById("scoreForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const entry = {
      id: Date.now().toString(36),
      date: document.getElementById("sfDate").value,
      label: document.getElementById("sfLabel").value.trim(),
      l: document.getElementById("sfL").value === "" ? null : parseFloat(document.getElementById("sfL").value),
      r: document.getElementById("sfR").value === "" ? null : parseFloat(document.getElementById("sfR").value),
      w: document.getElementById("sfW").value === "" ? null : parseFloat(document.getElementById("sfW").value),
      s: document.getElementById("sfS").value === "" ? null : parseFloat(document.getElementById("sfS").value),
      note: document.getElementById("sfNote").value.trim(),
    };
    state.scores.push(entry);
    saveState();
    e.target.reset();
    document.getElementById("sfDate").value = localIso(new Date());
    renderScores();
    showToast("成绩已保存！");
  });

  document.getElementById("btnTheme").addEventListener("click", () => {
    state.dark = !state.dark;
    document.body.classList.toggle("dark", state.dark);
    document.getElementById("btnTheme").textContent = state.dark ? "☀️" : "🌙";
    saveState();
  });
  document.getElementById("btnTheme").textContent = state.dark ? "☀️" : "🌙";

  // Export / Import JSON backup
  document.getElementById("btnExport").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `许潼雅思记录备份-${localIso(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("已导出备份 JSON");
  });

  document.getElementById("inputImport").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        state = { ...structuredClone(defaultState), ...parsed };
        saveState();
        document.body.classList.toggle("dark", !!state.dark);
        renderAllDynamic();
        renderScores();
        showToast("已恢复打卡记录！");
      } catch {
        showToast("文件格式有误，恢复失败");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  // Initial render
  renderStats();
  renderCalendar();
  renderDayPanel();
  renderCourses();
  renderVideos();
  renderTips();
  updateCalc();
  renderScores();
})();
