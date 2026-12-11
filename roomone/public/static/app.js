(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, props) {
    var e = document.createElement(tag), k, i, c;
    if (props) for (k in props) {
      if (k === "text") e.textContent = props[k];
      else if (k === "class") e.className = props[k];
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), props[k]);
      else e.setAttribute(k, props[k]);
    }
    for (i = 2; i < arguments.length; i++) {
      c = arguments[i];
      if (c == null) continue;
      e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return e;
  }

  var LEVEL = ["Room One", "Restricted", "Restricted"];
  var LEVELS_TO_SET = ["Room One", "Restricted"];
  var ROOMS = {
    path: { id: "path", kind: "Room", title: "The path", sub: "Say what you did. Meet the others." },
    wins: { id: "wins", kind: "Room", title: "Wins", sub: "Numbers only." },
    ecom: { id: "ecom", kind: "Room", title: "Ecom", sub: "Products, shops, ads." },
    sales: { id: "sales", kind: "Room", title: "Sales", sub: "Leads, offers, follow-up." },
    development: { id: "development", kind: "Room", title: "Development", sub: "Websites, apps, tools." },
    closing: { id: "closing", kind: "Room", title: "Closing", sub: "Calls, deals, getting paid." },
    restricted: { id: "restricted", kind: "Room", title: "Restricted", sub: "For those who made it.", min: 1 }
  };
  var S = null;
  var chat = { room: null, last: 0, timer: null, msgs: [], polls: 0, busy: false };
  var formDay = null;

  function setStatus(text) {
    var s = $("status");
    s.textContent = text || "";
    s.hidden = !text;
  }
  function api(path, body) {
    return fetch(path, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin"
    }).then(function (r) {
      if (r.status === 401) { location.href = "/login"; throw new Error("Signed out."); }
      if (r.status === 402) { location.href = "/app"; throw new Error("Membership needed."); }
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || "Something went wrong. Try again.");
        return j;
      });
    });
  }
  function fail(e) { setStatus(e && e.message ? e.message : "Something went wrong. Try again."); }
  function no(id) { return "No. " + ("00" + id).slice(-3); }
  function rank() { return S && S.me.admin ? 1 : (S ? Math.min(1, S.me.level) : 0); }

  /* ---------- views ---------- */
  var VIEWS = ["program", "board", "training", "lesson", "code", "chat", "teams", "direct", "account", "members"];
  function show(view, navKey) {
    VIEWS.forEach(function (v) { var s = $("v-" + v); if (s) s.hidden = v !== view; });
    var btns = document.querySelectorAll(".nav button");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i], key = b.getAttribute("data-view") || "room:" + b.getAttribute("data-room");
      if (key === navKey) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    }
    if (view !== "chat") { closeChat(); location.hash = view === "lesson" ? "training" : view; }
    setStatus("");
  }
  document.querySelector(".side").addEventListener("click", function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-view")) show(b.getAttribute("data-view"), b.getAttribute("data-view"));
    else if (b.hasAttribute("data-room")) openRoom(ROOMS[b.getAttribute("data-room")], "room:" + b.getAttribute("data-room"));
  });

  /* ---------- program ---------- */
  function renderProgram() {
    var me = S.me, days = me.days || {}, grid = $("days"), i, cls, logged = 0, missed = 0, up = 0;
    grid.textContent = "";
    for (i = 1; i <= 30; i++) {
      cls = "";
      if (days[i]) { cls = "done"; logged++; if (days[i].up) up++; }
      else if (me.path && i < me.day) { cls = "missed"; missed++; }
      if (me.path && i === me.day) cls += " today";
      grid.appendChild(el("span", { class: cls.trim(), text: String(i) }));
    }
    $("t-day").textContent = String(Math.max(0, Math.min(30, me.day || 0)));
    $("t-logged").textContent = String(logged);
    $("t-missed").textContent = String(missed);
    $("t-up").textContent = String(up);
    $("run-path").textContent = me.path || "No path set yet.";
    $("run-goal").textContent = me.path ? "Day 30: " + (me.goal || "") + (me.wake ? " \u00b7 Up at " + me.wake : "") : "";
    $("log-up-text").textContent = me.wake ? "I was up at " + me.wake : "I was up on time";
    var steps = document.querySelectorAll("#ladder div"), lv = rank();
    for (i = 0; i < steps.length; i++) steps[i].className = Number(steps[i].getAttribute("data-step")) === lv ? "here" : "";

    $("join-form").hidden = !!me.path;
    $("log-form").hidden = !me.path;
    if (!me.path) {
      if (!$("join-start").value) $("join-start").value = S.today;
      $("join-start").min = S.today;
      return;
    }
    var d = me.day, open = d >= 1 && d <= 30;
    $("log-title").textContent = open ? "Log day " + d : (d < 1 ? "Not started yet" : "Thirty days done");
    $("log-go").disabled = !open;
    $("log-did").disabled = $("log-num").disabled = !open;
    if (d < 1) $("log-note").textContent = "Your run starts on " + me.start + ".";
    else if (d > 30) $("log-note").textContent = "The review is next.";
    else if (days[d]) $("log-note").textContent = "Saved. You can change today until midnight.";
    else $("log-note").textContent = "Only today can be logged. A missed day stays missed.";
    if (open && formDay !== d) {
      formDay = d;
      $("log-up").checked = !!(days[d] && days[d].up);
      $("log-did").value = days[d] ? days[d].did || "" : "";
      $("log-num").value = days[d] && days[d].num != null ? days[d].num : "";
    }
  }
  $("join-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var path = $("join-path").value.trim(), start = $("join-start").value;
    var goal = $("join-goal").value.trim(), wake = $("join-wake").value;
    if (!path || !start || !goal || !wake) return;
    $("join-go").disabled = true;
    api("/api/path", { path: path, goal: goal, wake: wake, start: start }).then(load, fail).then(function () { $("join-go").disabled = false; });
  });
  $("log-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var did = $("log-did").value.trim(), raw = $("log-num").value;
    if (!did) return;
    $("log-go").disabled = true;
    api("/api/log", { did: did, num: raw === "" ? null : Number(raw), up: $("log-up").checked }).then(load, fail).then(function () { $("log-go").disabled = false; });
  });

  /* ---------- board ---------- */
  function renderBoard() {
    var body = $("board-rows");
    body.textContent = "";
    S.board.forEach(function (r) {
      body.appendChild(el("tr", null,
        el("td", { class: "n", text: no(r.id) }),
        el("td", { text: r.name }),
        el("td", { text: r.path || "" }),
        el("td", { class: "n", text: Math.max(0, Math.min(30, r.day)) + "/30" }),
        el("td", { class: "n", text: String(r.logged) }),
        el("td", { class: "n", text: String(r.missed) }),
        el("td", { class: "n", text: String(r.ontime) }),
        el("td", { class: "n", text: r.today != null ? String(r.today) : "–" }),
        el("td", { text: LEVEL[r.level] })));
    });
    $("board-empty").hidden = S.board.length > 0;
  }

  /* ---------- chat ---------- */
  function closeChat() {
    if (chat.timer) { clearInterval(chat.timer); chat.timer = null; }
    chat.room = null; chat.msgs = []; chat.last = 0; chat.polls = 0;
  }
  function openRoom(room, navKey) {
    show("chat", navKey || "");
    closeChat();
    chat.room = room;
    $("chat-kind").textContent = room.kind;
    $("chat-title").textContent = room.title;
    $("chat-sub").textContent = room.sub || "";
    $("msgs").textContent = "";
    $("lockbox").hidden = true; $("msgs").hidden = false; $("compose").hidden = false;
    poll(true);
    chat.timer = setInterval(function () { poll(false); }, 3000);
  }
  function poll(full) {
    var room = chat.room;
    if (!room || chat.busy) return;
    chat.polls++;
    if (chat.polls % 10 === 0) full = true;
    chat.busy = true;
    api("/api/room?id=" + encodeURIComponent(room.id) + (full ? "" : "&after=" + chat.last)).then(function (j) {
      chat.busy = false;
      if (chat.room !== room) return;
      if (j.locked) {
        clearInterval(chat.timer); chat.timer = null;
        $("lockbox").hidden = false; $("msgs").hidden = true; $("compose").hidden = true;
        $("lock-sub").textContent = j.why === "pay" ? "You made it. Start your membership to enter." : "Opens after day 30, for those who finished the training.";
        $("lock-pay").hidden = j.why !== "pay";
        return;
      }
      if (full) chat.msgs = j.messages; else chat.msgs = chat.msgs.concat(j.messages);
      if (chat.msgs.length) chat.last = chat.msgs[chat.msgs.length - 1].id;
      if (full || j.messages.length) renderMsgs();
    }, function () { chat.busy = false; });
  }
  function renderMsgs() {
    var box = $("msgs"), stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.textContent = "";
    if (!chat.msgs.length) box.appendChild(el("p", { class: "empty", text: "No word yet. Say the first one." }));
    chat.msgs.forEach(function (m) {
      var head = el("header", null,
        el("b", { text: m.name }),
        m.username ? el("span", { class: "handle", text: "@" + m.username }) : null,
        el("time", { text: new Date(m.ts).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) }));
      if (m.member === S.me.id || S.me.admin) head.appendChild(el("button", { type: "button", text: "Remove", onclick: function () {
        api("/api/message/delete", { id: m.id }).then(function () { poll(true); }, fail);
      } }));
      box.appendChild(el("div", { class: "msg" }, head, el("p", { text: m.text })));
    });
    if (stick) box.scrollTop = box.scrollHeight;
  }
  function send() {
    var t = $("compose-text"), text = t.value.trim();
    if (!text || !chat.room) return;
    $("compose-go").disabled = true;
    api("/api/room", { id: chat.room.id, text: text }).then(function () {
      t.value = ""; setStatus(""); poll(false);
    }, fail).then(function () { $("compose-go").disabled = false; });
  }
  $("compose").addEventListener("submit", function (ev) { ev.preventDefault(); send(); });
  $("compose-text").addEventListener("keydown", function (ev) {
    if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); send(); }
  });

  /* ---------- groups ---------- */
  var groupFilter = "", inviteFor = null;
  function groupLine(t) {
    return (t.open ? "Open" : "Invite only") + " · " + t.n + (t.n === 1 ? " member" : " members") + (t.about ? " · " + t.about : "");
  }
  function groupSection(title, list, build) {
    if (!list.length) return null;
    var rows = el("div", { class: "rows" });
    list.forEach(function (t) { build(t, rows); });
    return el("div", { class: "topic" }, el("div", { class: "topic-head" }, el("span", { class: "label", text: title }), el("span", { class: "label", text: String(list.length) })), rows);
  }
  function renderTeams() {
    var box = $("team-rows");
    if (box.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    var q = groupFilter.toLowerCase();
    var match = function (t) { return !q || t.name.toLowerCase().indexOf(q) > -1 || t.about.toLowerCase().indexOf(q) > -1; };
    var invited = S.teams.filter(function (t) { return t.invited && !t.mine; });
    var mine = S.teams.filter(function (t) { return t.mine && match(t); });
    var open = S.teams.filter(function (t) { return !t.mine && !t.invited && t.open && match(t); });
    box.textContent = "";
    var sections = [
      groupSection("Invitations", invited, function (t, rows) {
        rows.appendChild(el("div", { class: "row" }, el("div", null, el("b", { text: t.name }), el("span", { text: groupLine(t) })),
          el("div", { class: "acts" },
            el("button", { class: "btn", type: "button", text: "Accept", onclick: function () { api("/api/team/join", { id: t.id }).then(load, fail); } }),
            el("button", { class: "btn ghost", type: "button", text: "Decline", onclick: function () { api("/api/team/decline", { id: t.id }).then(load, fail); } }))));
      }),
      groupSection("Your groups", mine, function (t, rows) {
        rows.appendChild(el("div", { class: "row" }, el("div", null, el("b", { text: t.name }), el("span", { text: groupLine(t) })),
          el("div", { class: "acts" },
            el("button", { class: "btn", type: "button", text: "Open room", onclick: function () { openRoom({ id: "team:" + t.id, kind: "Group", title: t.name, sub: groupLine(t) }, "teams"); } }),
            el("button", { class: "btn ghost", type: "button", text: "Invite", onclick: function () { inviteFor = inviteFor === t.id ? null : t.id; renderTeams(); var f = $("invite-name"); if (f) f.focus(); } }),
            el("button", { class: "btn ghost", type: "button", text: "Leave", onclick: function () { api("/api/team/leave", { id: t.id }).then(load, fail); } }))));
        if (inviteFor === t.id) {
          var input = el("input", { id: "invite-name", maxlength: "21", "aria-label": "Username to invite", placeholder: "username", autocapitalize: "none", spellcheck: "false" });
          var form = el("form", { class: "inline invite" }, input, el("button", { class: "btn", type: "submit", text: "Send invite" }));
          form.addEventListener("submit", function (ev) {
            ev.preventDefault();
            var name = input.value.trim();
            if (!name) return;
            api("/api/team/invite", { id: t.id, username: name }).then(function () { inviteFor = null; input.blur(); setStatus("Invite sent to @" + name.replace(/^@/, "") + "."); return load(); }, fail);
          });
          rows.appendChild(form);
        }
      }),
      groupSection("Open groups", open, function (t, rows) {
        rows.appendChild(el("div", { class: "row" }, el("div", null, el("b", { text: t.name }), el("span", { text: groupLine(t) })),
          el("div", { class: "acts" }, el("button", { class: "btn", type: "button", text: "Join", onclick: function () { api("/api/team/join", { id: t.id }).then(load, fail); } }))));
      })
    ];
    var any = false;
    sections.forEach(function (sec) { if (sec) { box.appendChild(sec); any = true; } });
    $("team-empty").hidden = any;
    $("team-empty").textContent = q ? "No group by that name." : "No groups yet. Start the first one.";
  }
  $("team-search").addEventListener("input", function () { groupFilter = $("team-search").value.trim(); renderTeams(); });
  $("team-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("team-name").value.trim();
    if (!name) return;
    api("/api/team", { name: name, about: $("team-about").value.trim(), open: $("team-open").checked }).then(function () {
      $("team-name").value = ""; $("team-about").value = ""; $("team-open").checked = true; setStatus("");
      return load();
    }, fail);
  });

  /* ---------- people ---------- */
  var peopleFilter = "";
  function renderDirect() {
    var box = $("direct-rows"), q = peopleFilter.toLowerCase().replace(/^@/, "");
    var list = S.people.filter(function (p) { return !q || (p.username || "").indexOf(q) > -1 || p.name.toLowerCase().indexOf(q) > -1; });
    box.textContent = "";
    list.slice(0, 100).forEach(function (p) {
      box.appendChild(el("div", { class: "row" },
        el("div", null, el("b", { text: p.name }), el("span", { text: (p.username ? "@" + p.username + " · " : "") + no(p.id) + " · " + LEVEL[p.level] + (p.path ? " · " + p.path : "") })),
        el("div", { class: "acts" }, el("button", { class: "btn", type: "button", text: "Message", onclick: function () {
          openRoom({ id: "dm:" + p.id, kind: "Direct", title: p.name, sub: (p.username ? "@" + p.username + " · " : "") + "Only the two of you can read this." }, "direct");
        } }))));
    });
    $("direct-empty").hidden = list.length > 0;
    $("direct-empty").textContent = q ? "Nobody by that name." : "No other members yet.";
  }
  $("people-search").addEventListener("input", function () { peopleFilter = $("people-search").value.trim(); renderDirect(); });

  /* ---------- training ---------- */
  var lesson = null, editing = null;
  function renderTraining() {
    var box = $("lesson-list"), by = {};
    box.textContent = "";
    S.lessons.forEach(function (l) { (by[l.topic] = by[l.topic] || []).push(l); });
    S.topics.forEach(function (topic) {
      var list = by[topic];
      if (!list) return;
      var done = list.filter(function (l) { return l.done; }).length;
      var rows = el("div", { class: "rows" });
      list.forEach(function (l) {
        rows.appendChild(el("div", { class: "row" },
          el("div", null, el("b", { text: l.title }), el("span", { text: l.done ? "Done" : "Open" })),
          el("div", { class: "acts" }, el("button", { class: l.done ? "btn ghost" : "btn", type: "button", text: l.done ? "Read again" : "Read", onclick: function () { openLesson(l.id); } }))));
      });
      box.appendChild(el("div", { class: "topic" }, el("div", { class: "topic-head" }, el("span", { class: "label", text: topic }), el("span", { class: "label", text: done + " of " + list.length + " done" })), rows));
    });
    $("lesson-empty").hidden = S.lessons.length > 0;
    $("lesson-empty").textContent = S.me.admin ? "No lessons yet. Write the first one." : "No lessons yet. The first one is on its way.";
  }
  function showLesson() {
    $("lesson-view-topic").textContent = lesson.topic;
    $("lesson-view-title").textContent = lesson.title;
    $("lesson-view-body").textContent = lesson.body;
    var ok = typeof lesson.link === "string" && lesson.link.indexOf("https://") === 0;
    $("lesson-view-linkrow").hidden = !ok;
    if (ok) $("lesson-view-link").setAttribute("href", lesson.link);
    $("lesson-done").textContent = lesson.done ? "Done. Mark as open" : "Mark done";
    $("lesson-done").className = lesson.done ? "btn ghost" : "btn";
  }
  function openLesson(id) {
    api("/api/lesson?id=" + id).then(function (j) { lesson = j; showLesson(); show("lesson", "training"); renderAll(); }, fail);
  }
  $("lesson-back").addEventListener("click", function () { show("training", "training"); });
  $("lesson-done").addEventListener("click", function () {
    if (!lesson) return;
    api("/api/lesson/done", { id: lesson.id, done: !lesson.done }).then(function () { lesson.done = !lesson.done; showLesson(); return load(); }, fail);
  });
  function resetLessonForm() {
    editing = null;
    $("lesson-form-title").textContent = "New lesson";
    $("lesson-save").textContent = "Publish";
    $("lesson-cancel").hidden = true;
    $("lesson-title").value = ""; $("lesson-body").value = ""; $("lesson-link").value = "";
  }
  $("lesson-edit").addEventListener("click", function () {
    if (!lesson) return;
    editing = lesson.id;
    $("lesson-form-title").textContent = "Edit lesson";
    $("lesson-save").textContent = "Save";
    $("lesson-cancel").hidden = false;
    $("lesson-topic").value = lesson.topic; $("lesson-title").value = lesson.title; $("lesson-body").value = lesson.body; $("lesson-link").value = lesson.link || "";
    show("training", "training"); renderAll();
    $("lesson-title").focus();
  });
  $("lesson-cancel").addEventListener("click", resetLessonForm);
  $("lesson-delete").addEventListener("click", function () {
    if (!lesson) return;
    var b = $("lesson-delete");
    if (b.getAttribute("data-sure") !== "1") { b.setAttribute("data-sure", "1"); b.textContent = "Press again to delete"; return; }
    api("/api/admin/lesson/delete", { id: lesson.id }).then(function () { b.removeAttribute("data-sure"); b.textContent = "Delete"; lesson = null; show("training", "training"); return load(); }, fail);
  });
  $("lesson-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var body = { topic: $("lesson-topic").value, title: $("lesson-title").value.trim(), body: $("lesson-body").value.trim(), link: $("lesson-link").value.trim() };
    if (editing !== null) body.id = editing;
    $("lesson-save").disabled = true;
    api("/api/admin/lesson", body).then(function () { resetLessonForm(); setStatus(""); return load(); }, fail).then(function () { $("lesson-save").disabled = false; });
  });

  /* ---------- account ---------- */
  var nameFilled = false;
  function renderAccount() {
    $("account-no").textContent = no(S.me.id);
    $("account-email").textContent = (S.me.username ? "@" + S.me.username + " \u00b7 " : "") + S.me.email + (S.me.admin ? " \u00b7 Owner" : (S.me.free ? " \u00b7 Free account, for good" : ""));
    if (!nameFilled) { $("account-name").value = S.me.name; $("account-username").value = S.me.username; nameFilled = true; }
  }
  $("name-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    api("/api/account/name", { name: $("account-name").value.trim(), username: $("account-username").value.trim() }).then(function () { setStatus("Saved."); return load(); }, fail);
  });
  $("pass-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    api("/api/account/password", { current: $("pass-current").value, next: $("pass-next").value }).then(function () {
      $("pass-current").value = ""; $("pass-next").value = ""; setStatus("Password changed.");
    }, fail);
  });

  /* ---------- members (owner) ---------- */
  function renderMembers() {
    var body = $("member-rows");
    if (!S.members || !body || body.contains(document.activeElement)) return;
    body.textContent = "";
    S.members.forEach(function (m) {
      var sel = el("select", { "aria-label": "Level for " + m.name });
      LEVELS_TO_SET.forEach(function (name, i) {
        var o = el("option", { value: String(i), text: name });
        if (i === Math.min(1, m.level)) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener("change", function () {
        api("/api/admin/level", { member: m.id, level: Number(sel.value) }).then(load, fail);
      });
      var state = m.status === "closed" ? "Closed" : (!m.verified ? "Email not confirmed" : (m.owner ? "Owner" : (m.free ? "Free seat" : (m.sub ? "Paying" : "Not paid"))));
      body.appendChild(el("tr", null,
        el("td", { class: "n", text: no(m.id) }),
        el("td", { text: m.name + (m.username ? " @" + m.username : "") }),
        el("td", { text: m.email }),
        el("td", { text: state }),
        el("td", null, sel),
        el("td", null, el("button", { type: "button", text: "Reset link", onclick: function () {
          api("/api/admin/reset", { member: m.id }).then(function (j) {
            $("reset-box").hidden = false;
            $("reset-box").textContent = "Send this link to " + m.name + ". It works once, for 24 hours: " + j.link;
          }, fail);
        } })),
        el("td", null, el("button", { type: "button", text: m.status === "closed" ? "Reopen" : "Close", onclick: function () {
          api("/api/admin/close", { member: m.id, closed: m.status !== "closed" }).then(load, fail);
        } }))));
    });
  }

  /* ---------- shared ---------- */
  function renderAll() {
    var me = S.me;
    renderProgram(); renderBoard(); renderTraining(); renderAccount(); renderTeams(); renderDirect(); renderMembers();
    $("me-no").textContent = no(me.id);
    $("me-name").textContent = me.name;
    $("me-level").textContent = me.admin ? "Owner" : LEVEL[me.level];
    $("me-billing").hidden = !me.sub;
    var locks = document.querySelectorAll("[data-lock]");
    for (var i = 0; i < locks.length; i++) locks[i].hidden = rank() >= Number(locks[i].getAttribute("data-lock"));
    var adm = document.querySelectorAll("[data-admin]");
    for (i = 0; i < adm.length; i++) adm[i].hidden = !me.admin;
  }
  function load() {
    return api("/api/state").then(function (j) { S = j; renderAll(); });
  }

  load().then(function () {
    setStatus("");
    var start = (location.hash || "").slice(1);
    if (VIEWS.indexOf(start) > -1 && start !== "chat" && start !== "lesson" && (start !== "members" || S.me.admin)) show(start, start);
  }, fail);
  setInterval(function () { if (!document.hidden) load().catch(function () {}); }, 20000);
})();
