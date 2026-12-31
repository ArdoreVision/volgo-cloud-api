(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, props) {
    var e = document.createElement(tag), k, i, c;
    if (props) for (k in props) {
      if (props[k] == null) continue;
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

  /* A room opens from its own level up. The server sends the names of the levels and of any further room this member is in. */
  var LEVEL = ["The Big 30", "Room One"];
  var ROOMS = {
    start: { slug: "start", min: 0, sub: "Say GM. Show your work. Ask for help.", hello: "This is where you start." },
    roomone: { slug: "room-one", min: 1, sub: "The network. Post what you need, help others.", hello: "Welcome to Room One." },
    wins: { slug: "wins", min: 1, sub: "Share a win. Show the number.", hello: "Welcome to #wins." }
  };
  /* Pages that are not chats. `space` is the part of the left rail they belong to. */
  var PAGES = {
    program: { slug: "Dashboard", sub: "Your day at a glance.", space: "home" },
    work: { slug: "Work", sub: "Tasks and hours.", space: "home", nav: "program" },
    sport: { slug: "Sport", sub: "Minutes per day.", space: "home", nav: "program" },
    sleep: { slug: "Sleep", sub: "Hours per night.", space: "home", nav: "program" },
    finance: { slug: "Finance", sub: "Money in, money out.", space: "home", nav: "program" },
    training: { slug: "My work", sub: "Your tasks: today, this week, month and year.", space: "home" },
    affiliate: { slug: "Affiliate", sub: "Share your link. Earn when people pay.", space: "home" },
    lesson: { slug: "Task", sub: "", space: "home", nav: "training" },
    members: { slug: "Members", sub: "Owner only.", space: "home" },
    tasksadmin: { slug: "Write tasks", sub: "Owner only.", space: "home" },
    teams: { slug: "Teams", sub: "Find or start a team.", space: "home", min: 1 },
    direct: { slug: "People", sub: "Your matches, and anyone you look for.", space: "home" },
    account: { slug: "Account", sub: "Your profile, name and password." },
    profile: { slug: "Profile", sub: "", space: "home" }
  };
  var S = null;
  var chat = { room: null, last: 0, timer: null, msgs: [], polls: 0, busy: false, members: null };
  var formDate = null;
  var view = "training", space = "home", current = "view:training", lastHome = { view: "training" };

  var toastT = null;
  function setStatus(text, kind) {
    var s = $("status");
    s.textContent = "";
    s.hidden = !text;
    s.className = "status toast" + (kind ? " " + kind : /^(sent|saved|done|thanks|deal sent|you're|.*is on its way|.*blocked|.*unblocked)/i.test(text || "") ? " ok" : "");
    if (text) { s.appendChild(document.createTextNode(text)); }
    clearTimeout(toastT);
    if (text) toastT = setTimeout(function () { s.hidden = true; }, kind === "err" ? 7000 : 4200);
  }
  function api(path, body) {
    return fetch(path, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin"
    }).catch(function () { throw new Error("No connection. Check your internet."); }).then(function (r) {
      if (r.status === 401) { try { localStorage.removeItem("ro_cache1"); } catch (e) { /* ignore */ } location.href = "/login"; throw new Error("Signed out."); }
      if (r.status === 402) { location.href = "/app"; throw new Error("Membership needed."); }
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error) || "Something went wrong. Try again.");
        return j;
      });
    });
  }
  function fail(e) { setStatus(e && e.message ? e.message : "Something went wrong. Try again.", "err"); }
  function no(id) { return "No. " + ("00" + id).slice(-3); }
  /* The owner can look at the platform the way a new member sees it. Only the view changes. */
  var preview = false;
  try { preview = sessionStorage.getItem("ro_preview") === "1"; } catch (e) { /* ignore */ }
  function owner() { return !!(S && S.me.admin && !preview); }
  function rank() { return S && S.me.admin ? (preview ? 0 : 2) : (S ? Math.max(0, Math.min(2, S.me.level)) : 0); }
  function initial(name) { return (String(name || "?").trim().charAt(0) || "?").toUpperCase(); }
  function avSrc(p) { return "/api/avatar?id=" + p.id + "&v=" + p.av; }
  /** Puts a member's photo, or the first letter of their name, into an avatar box. */
  function fillAv(box, p, size) {
    box.className = "av" + (size ? " " + size : "") + (p && p.owner ? " own" : "") + (p && p.av ? " pic" : "") + (p && p.avail && !p.self ? " avail" : "");
    box.textContent = "";
    if (p && p.av) box.appendChild(el("img", { src: avSrc(p), alt: "", loading: "lazy" }));
    else box.textContent = initial(p && p.name);
    return box;
  }
  function avatar(p, size) { return fillAv(el("span", { "aria-hidden": "true" }), p, size); }
  function meAsPerson() { var me = S.me; return { id: me.id, name: me.name, username: me.username, level: me.level, path: me.path, owner: me.admin, self: true, builds: me.builds, seeking: me.seeking, offering: me.offering, skills: me.skills, bio: me.bio, av: me.av, private: me.private, lv: me.lv }; }
  /** The words a search matches: name, username, skills and the member's card. */
  function haystack(p) { return [p.name, p.username, p.builds, p.seeking, p.offering, (p.skills || []).join(" ")].join(" ").toLowerCase(); }
  function person(id) {
    if (!S) return null;
    if (id === S.me.id) return meAsPerson();
    for (var i = 0; i < S.people.length; i++) if (S.people[i].id === id) return S.people[i];
    return null;
  }
  function levelOf(p) { return p.owner ? "Owner" : LEVEL[p.level] || LEVEL[0]; }

  /* ---------- unread marks (kept in this browser) ---------- */
  var seen = null;
  try { seen = JSON.parse(localStorage.getItem("ro_seen") || "null"); } catch (e) { seen = null; }
  var firstVisit = !seen || typeof seen !== "object";
  if (firstVisit) seen = {};
  function saveSeen() { try { localStorage.setItem("ro_seen", JSON.stringify(seen)); } catch (e) { /* private mode */ } }
  function markSeen(key, id) {
    if (!id || (seen[key] || 0) >= id) return;
    seen[key] = id; saveSeen(); renderUnread();
  }
  function unread(key) {
    var l = S && S.latest ? S.latest[key] : 0;
    return !!l && l > (seen[key] || 0) && !(chat.room && chat.room.id === key);
  }

  /* ---------- frame: rail, side, bar ---------- */
  var VIEWS = ["program", "work", "sport", "sleep", "finance", "training", "affiliate", "lesson", "chat", "teams", "direct", "account", "members", "profile", "tasksadmin"];
  function setHash(h) { try { history.replaceState(null, "", "#" + h); } catch (e) { /* ignore */ } }
  function setBar(glyph, title, sub) {
    $("bar-glyph").textContent = glyph || "";
    $("bar-glyph").hidden = !glyph;
    $("bar-title").textContent = title;
    $("bar-sub").textContent = sub || "";
    $("bar-sub").hidden = !sub;
  }
  function team(id) {
    if (!S) return null;
    for (var i = 0; i < S.teams.length; i++) if (S.teams[i].id === id) return S.teams[i];
    return null;
  }
  function setSpace(sp) {
    space = sp;
    $("app").classList.toggle("dmspace", sp === "dm");
    var g = sp.indexOf("g:") === 0 ? team(Number(sp.slice(2))) : null;
    $("pane-home").hidden = !(sp === "home" || sp === "find");
    $("pane-dm").hidden = sp !== "dm";
    $("pane-group").hidden = !g;
    $("side-head").textContent = g ? g.name : (sp === "dm" ? "Messages" : "Room One");
    if (g) {
      $("group-about").textContent = groupLine(g);
      $("side-invite").hidden = true;
      resetLeave();
    }
    markNav();
  }
  function markNav() {
    var i, b, key, list = document.querySelectorAll("#pane-home .ch");
    for (i = 0; i < list.length; i++) {
      b = list[i];
      key = b.hasAttribute("data-view") ? "view:" + b.getAttribute("data-view") : "room:" + b.getAttribute("data-room");
      if (key === current) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    }
    var pills = { "rail-home": "home", "rail-dm": "dm" };
    for (key in pills) { if (space === pills[key]) $(key).setAttribute("aria-current", "true"); else $(key).removeAttribute("aria-current"); }
    list = document.querySelectorAll("#rail-groups .pill");
    for (i = 0; i < list.length; i++) { if ("g:" + list[i].getAttribute("data-group") === space) list[i].setAttribute("aria-current", "true"); else list[i].removeAttribute("aria-current"); }
    list = document.querySelectorAll("#dm-list .ch");
    for (i = 0; i < list.length; i++) { if ("dm:" + list[i].getAttribute("data-person") === current) list[i].setAttribute("aria-current", "true"); else list[i].removeAttribute("aria-current"); }
    // the tabs on a phone
    var on = current.indexOf("dm:") === 0 ? "dm" : current.indexOf("room:") === 0 || current.indexOf("team:") === 0 || current === "view:teams" ? "chat"
      : current === "view:training" ? "training" : current === "view:affiliate" ? "affiliate" : current === "view:direct" ? "direct"
      : (current === "view:profile" || current === "profile:" + (S && S.me ? S.me.id : "")) ? "profile" : "";
    var xon = on === "chat" ? (current === "room:roomone" || current === "room:wins" ? "home" : current === "view:teams" || current.indexOf("team:") === 0 ? "teams" : "") : on;
    if (current === "view:members") xon = "members";
    list = document.querySelectorAll("#xnav .xi");
    for (i = 0; i < list.length; i++) { if (list[i].getAttribute("data-x") === xon) list[i].setAttribute("aria-current", "page"); else list[i].removeAttribute("aria-current"); }
    list = document.querySelectorAll("#tabs .mtab");
    for (i = 0; i < list.length; i++) { if (list[i].getAttribute("data-tab") === on) list[i].setAttribute("aria-current", "page"); else list[i].removeAttribute("aria-current"); }
  }
  function showView(v) {
    view = v;
    VIEWS.forEach(function (x) { var s = $("v-" + x); if (s) s.hidden = x !== v; });
    setStatus("");
  }
  /** Opens a page that is not a chat. */
  function go(v) {
    if (v === "program") v = "training"; // the dashboard is gone: My work is the home page
    if (v === "profile") return openProfile(String(S.me.id));
    var pg = PAGES[v];
    if (pg.min && rank() < pg.min) return lockedPage(pg.slug, "view:" + v);
    if (v === "affiliate" && S.affiliate !== "open") return lockedPage(pg.slug, "view:affiliate", "Opens on " + (S.affiliate || "1 January 2027") + ".", "Your own link, with a share of every payment from the people you bring in.");
    closeChat();
    showView(v);
    current = "view:" + (pg.nav || v);
    setBar("", pg.slug, pg.sub);
    if (pg.space) setSpace(pg.space); else markNav();
    if (pg.space === "home") lastHome = { view: v === "lesson" ? "training" : v };
    setHash(v === "lesson" ? "training" : v);
    if (v === "affiliate") loadAffiliate();
    if (v === "account") loadMine();
    // Coming back to the dashboard: fetch fresh data, so today's list shows what was just done elsewhere.
    if (v === "program" && S && Date.now() - lastLoad > 1500) load().catch(function () {});
    syncPeople(); renderUnread();
  }

  /* drawers on small screens, the members list, the profile card */
  var peopleWide = true, peopleDrawer = false, popBack = null;
  try { peopleWide = localStorage.getItem("ro_people") !== "0"; } catch (e) { /* ignore */ }
  function narrow() { return window.matchMedia("(max-width:1100px)").matches; }
  function navOpen() { return $("app").classList.contains("nav-open"); }
  function syncShade() {
    $("shade").hidden = !(navOpen() || !$("pop").hidden || !$("tsheet").hidden || !$("qrsheet").hidden || (narrow() && !$("people").hidden));
  }
  function openNav() { $("app").classList.add("nav-open"); $("open-nav").setAttribute("aria-expanded", "true"); syncShade(); }
  function closeNav() { $("app").classList.remove("nav-open"); $("open-nav").setAttribute("aria-expanded", "false"); syncShade(); }
  function syncPeople() {
    var can = view === "chat" && chat.room && chat.room.kind !== "dm" && !chat.locked;
    var on = !!can && (narrow() ? peopleDrawer : peopleWide);
    $("toggle-people").hidden = !can;
    $("toggle-people").setAttribute("aria-pressed", on ? "true" : "false");
    $("people").hidden = !on;
    if (on) renderPeople();
    syncShade();
  }
  /* ---------- push notifications ---------- */
  var pushOk = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  var isIos = /iP(hone|ad|od)/.test(navigator.userAgent), standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  var swReg = null;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").then(function (r) { swReg = r; renderPush(); }).catch(function () {});
  function keyBytes(b64) { var p = "=".repeat((4 - b64.length % 4) % 4), s = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function pushSub() { return swReg && swReg.pushManager ? swReg.pushManager.getSubscription() : Promise.resolve(null); }
  function pushOn() {
    if (!pushOk) { if (isIos && !standalone) { $("push-ios").hidden = false; go("account"); setStatus("On iPhone: Share, then Add to Home Screen. Open Room One from there and turn on push."); } else setStatus("This browser can't get push notifications."); return Promise.resolve(false); }
    return Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") { setStatus("Push is blocked. Allow notifications for Room One in your phone's settings."); return false; }
      return api("/api/push/key").then(function (j) {
        return (swReg ? Promise.resolve(swReg) : navigator.serviceWorker.ready).then(function (reg) { swReg = reg; return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(j.key) }); });
      }).then(function (sub) { return api("/api/push/subscribe", { endpoint: sub.endpoint }); }).then(function () { setStatus("Push is on. You'll get messages, jobs and your team here."); renderPush(); return true; });
    }).catch(function (e) { fail(e); return false; });
  }
  function pushOff() {
    return pushSub().then(function (sub) { if (!sub) return; var ep = sub.endpoint; return sub.unsubscribe().then(function () { return api("/api/push/unsubscribe", { endpoint: ep }); }); }).then(function () { setStatus("Push is off on this phone."); renderPush(); });
  }
  function renderPush() {
    if (!S || !S.me) return;
    var P = S.me.push || { dm: true, jobs: true, team: true };
    $("push-dm").checked = P.dm; $("push-jobs").checked = P.jobs; $("push-team").checked = P.team;
    $("push-ios").hidden = !(isIos && !standalone);
    pushSub().then(function (sub) {
      var on = !!sub && Notification.permission === "granted";
      $("push-on").textContent = on ? "Turn off push" : "Turn on push";
      $("push-on").classList.toggle("ghost", on);
      $("push-state").textContent = on ? "On for this phone." : (pushOk || isIos ? "Get a message, a job or your team on your lock screen." : "This browser can't get push notifications.");
      var dismissed = false; try { dismissed = localStorage.getItem("ro_pushbar") === "1"; } catch (e) { /* ignore */ }
      $("pushbar").hidden = on || dismissed || !(pushOk || isIos) || !(chat.room && chat.room.id === "roomone");
    });
  }
  $("push-on").addEventListener("click", function () { pushSub().then(function (sub) { if (sub && Notification.permission === "granted") pushOff(); else pushOn(); }); });
  $("pushbar-on").addEventListener("click", function () { pushOn(); });
  $("pushbar-x").addEventListener("click", function () { $("pushbar").hidden = true; try { localStorage.setItem("ro_pushbar", "1"); } catch (e) { /* ignore */ } });
  ["push-dm", "push-jobs", "push-team"].forEach(function (id) {
    $(id).addEventListener("change", function () {
      var p = { dm: $("push-dm").checked, jobs: $("push-jobs").checked, team: $("push-team").checked };
      S.me.push = p; api("/api/push/prefs", p).then(function () { setStatus("Saved."); }, fail);
    });
  });
  /* the menu behind your face, like X */
  function openDraw() {
    var me = S.me, box = $("xd-me"); box.textContent = "";
    box.appendChild(avatar(meAsPerson(), "big"));
    box.appendChild(el("b", { text: me.name }));
    box.appendChild(el("span", { class: "xd-handle", text: "@" + (me.username || "") }));
    box.appendChild(el("span", { class: "xd-counts" }, el("b", { text: String(me.following || 0) }), " following   ", el("b", { text: String(me.followers || 0) }), " followers"));
    $("xdraw").hidden = false; $("xdraw-bg").hidden = false;
    requestAnimationFrame(function () { $("xdraw").classList.add("on"); $("xdraw-bg").classList.add("on"); });
  }
  function closeDraw() {
    $("xdraw").classList.remove("on"); $("xdraw-bg").classList.remove("on");
    setTimeout(function () { $("xdraw").hidden = true; $("xdraw-bg").hidden = true; }, 220);
  }
  $("open-nav").addEventListener("click", function () { if (narrow() && window.matchMedia("(max-width:760px)").matches) { openDraw(); return; } if (navOpen()) closeNav(); else openNav(); });
  $("xdraw-bg").addEventListener("click", closeDraw);
  $("xdraw").addEventListener("click", function (e) {
    var b = e.target.closest("[data-xd]"); if (!b) return;
    closeDraw(); if (b.getAttribute("data-xd") === "tour") { openTour(0); return; } setSpace("home"); go(b.getAttribute("data-xd"));
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("xdraw").hidden) closeDraw(); });
  $("toggle-people").addEventListener("click", function () {
    if (narrow()) peopleDrawer = !peopleDrawer;
    else { peopleWide = !peopleWide; try { localStorage.setItem("ro_people", peopleWide ? "1" : "0"); } catch (e) { /* ignore */ } }
    syncPeople();
  });
  /* ---------- the business card ---------- */
  var SOCIAL = [["instagram", "Instagram"], ["tiktok", "TikTok"], ["x", "X"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"], ["website", "Website"]];
  var popP = null;
  function handleOf(p) { return p.username ? "@" + p.username : p.name; }
  function shortLink(u) { return String(u).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""); }
  function socialLinks(box, socials) {
    box.textContent = "";
    SOCIAL.forEach(function (x) {
      var u = socials && socials[x[0]];
      if (u) box.appendChild(el("a", { href: u, target: "_blank", rel: "noopener noreferrer nofollow", title: shortLink(u) }, el("b", { text: x[1] }), el("span", { text: shortLink(u) })));
    });
  }
  /** On the back of the card: accepting a card is following that person. */
  function cardText(p) { return p.follow === "ok" ? "Card accepted" : (p.follow === "asked" ? "Asked. Tap to cancel." : "Accept card"); }
  function fillCounts(p) {
    $("pop-counts").textContent = p.self ? "This is your card." : (p.follow === "ok" ? "You follow " + handleOf(p) + "." : (p.follow === "asked" ? handleOf(p) + " decides." : "Accepting it means you follow " + handleOf(p) + ".")) + (p.followsYou ? " " + p.name.split(" ")[0] + " has your card." : "");
  }
  function followText(p) { return p.follow === "ok" ? "Following " + handleOf(p) : (p.follow === "asked" ? "Requested. Tap to cancel." : "Follow " + handleOf(p)); }
  function doFollow(p, done) {
    var on = !p.follow;
    api("/api/follow", { id: p.id, on: on }).then(function (j) {
      p.follow = j.follow;
      if (on && j.follow) setTimeout(function () { taskDoneAt("people"); }, 0);
      setStatus(j.follow === "asked" ? "Asked. " + p.name.split(" ")[0] + " has a private account and decides." : "");
      done(); load().catch(function () {});
    }, fail);
  }
  function setFaces() {
    var t = $("pop-flip").classList.contains("turned");
    $("pop-front").inert = t; $("pop-back").inert = !t;
    $("pop-front").setAttribute("aria-hidden", t ? "true" : "false"); $("pop-back").setAttribute("aria-hidden", t ? "false" : "true");
  }
  function turnCard() {
    $("pop-flip").classList.toggle("turned"); setFaces();
    ($("pop-flip").classList.contains("turned") ? (popP && popP.self ? $("pop-follow") : $("pop-follow")) : $("pop-turn")).focus();
  }
  $("pop-turn").addEventListener("click", turnCard);
  $("pop-turn-back").addEventListener("click", turnCard);
  function fillCard(p) {
    fillAv($("pop-av"), p, "big");
    $("pop-name").textContent = p.name;
    $("pop-handle").textContent = [p.username ? "@" + p.username : "", p.lv ? levelOf(p) : "", p.private ? "private account" : ""].filter(Boolean).join(", ");
    $("pop-level").textContent = [p.lv ? "Level " + p.lv : levelOf(p), p.dealsDone ? p.dealsDone + (p.dealsDone === 1 ? " deal done" : " deals done") : "", p.replyMins ? "replies in " + (p.replyMins < 60 ? p.replyMins + " min" : Math.round(p.replyMins / 60) + " h") : "", p.avail ? "available" : ""].filter(Boolean).join(" · ");
    /* The front is the status: what they build, or their bio. */
    var locked = p.private && !p.self && p.open === false, bio = $("pop-bio");
    bio.textContent = locked ? "Private card. Turn it over and accept it to see more." : (p.builds ? "Builds " + p.builds.replace(/^builds\s+/i, "") : (p.bio || (p.self ? "Your card is still empty. Fill it in under My profile." : "")));
    bio.classList.toggle("muted", locked || (!p.bio && !p.builds));
    $("pop-look").textContent = !locked && p.seeking ? "Looks for: " + p.seeking : (!locked && p.offering ? "Can help with: " + p.offering : "");
    $("pop-look").hidden = !$("pop-look").textContent;
    var sk = $("pop-skills"); sk.textContent = "";
    (p.skills || []).slice(0, 4).forEach(function (x) { sk.appendChild(el("span", { class: "chip", text: x })); });
    sk.hidden = !sk.childNodes.length;
    var so = $("pop-social"); so.textContent = "";
    SOCIAL.forEach(function (x) {
      var u = p.socials && p.socials[x[0]];
      if (u) so.appendChild(el("a", { href: u, target: "_blank", rel: "noopener noreferrer nofollow", title: shortLink(u), text: x[1] }));
    });
    if (!so.childNodes.length) so.appendChild(el("span", { class: "vc-mark", text: "Room One" }));
    var f = $("pop-follow");
    if (p.self) { f.textContent = "Show my QR code"; f.onclick = openQr; f.className = "btn vc-follow"; }
    else {
      f.textContent = cardText(p); f.className = "btn vc-follow" + (p.follow ? " done" : "");
      f.onclick = function () { doFollow(p, function () { f.textContent = cardText(p); f.className = "btn vc-follow" + (p.follow ? " done" : ""); fillCounts(p); }); };
    }
    fillCounts(p);
    $("pop-msg").hidden = !!p.self || rank() < 1 || !(p.level >= 1 || p.owner);
    var myTeams = (S.teams || []).filter(function (t) { return t.mine; });
    $("pop-team").hidden = !!p.self || !p.username || !myTeams.length || rank() < 1;
    $("pop-team").textContent = myTeams.length === 1 ? "Invite to " + myTeams[0].name : "Invite to a team";
    $("pop-team").onclick = function () {
      var t = myTeams.length === 1 ? myTeams[0] : null;
      if (!t) { closePop(); go("teams"); setStatus("Open your team and invite @" + p.username + "."); return; }
      $("pop-team").disabled = true;
      api("/api/team/invite", { id: t.id, username: p.username }).then(function () { $("pop-team").textContent = "Invited to " + t.name; load(); }, function (e) { $("pop-team").disabled = false; fail(e); });
    };
    $("pop-msg").onclick = function () {
      closePop(true); closeNav(); peopleDrawer = false; openDM(p);
      var first = p.name.split(" ")[0];
      $("compose-text").value = p.seeking ? "Hi " + first + ", I saw you look for " + p.seeking.replace(/[.\s]+$/, "") + ". " + (S.me.offering ? "I can help with " + S.me.offering.replace(/[.\s]+$/, "") + ". " : "") + "Shall we talk?" : "Hi " + first + ", ";
      grow(); $("compose-text").focus();
    };
    $("pop-work").onclick = function () { closePop(true); closeNav(); openProfile(p.username || String(p.id)); };
  }
  function openPop(p) {
    if (!p) return;
    popBack = document.activeElement; popP = p;
    $("pop-flip").classList.remove("turned"); setFaces();
    fillCard(p);
    $("pop").hidden = false;
    syncShade();
    $("pop-turn").focus();
    api("/api/profile?u=" + p.id).then(function (P) {
      if (popP !== p || $("pop").hidden) return;
      popP = P; fillCard(P);
    }).catch(function () {});
  }
  function closePop(skipFocus) {
    if ($("pop").hidden) return;
    $("pop").hidden = true;
    syncShade();
    if (!skipFocus && popBack && popBack.focus && document.contains(popBack)) popBack.focus();
    popBack = null;
  }
  $("pop-close").addEventListener("click", function () { closePop(); });
  $("shade").addEventListener("click", function () { closeQr(); closeSheet(); closePop(); closeNav(); if (narrow()) { peopleDrawer = false; syncPeople(); } });
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    if (!$("qrsheet").hidden) closeQr();
    else if (!$("tsheet").hidden) closeSheet();
    else if (!$("pop").hidden) closePop();
    else if (navOpen()) closeNav();
    else if (narrow() && !$("people").hidden) { peopleDrawer = false; syncPeople(); }
  });
  window.addEventListener("resize", syncPeople);

  /* clicks in the rail and the side */
  document.querySelector(".rail").addEventListener("click", function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    var sp = b.getAttribute("data-space");
    if (sp === "home") { if (lastHome.room) openHomeRoom(lastHome.room); else go(lastHome.view); }
    else if (sp === "dm") go("direct");
    else if (b.hasAttribute("data-group")) { var t = team(Number(b.getAttribute("data-group"))); if (t) { openGroup(t); closeNav(); } }
  });
  document.querySelector(".side").addEventListener("click", function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-view")) { go(b.getAttribute("data-view")); closeNav(); }
    else if (b.hasAttribute("data-room")) { openHomeRoom(b.getAttribute("data-room")); closeNav(); }
    else if (b.hasAttribute("data-person")) { var p = person(Number(b.getAttribute("data-person"))); if (p) { openDM(p); closeNav(); } }
    else if (b.id === "group-chat") closeNav();
  });

  /* ---------- dashboard and trackers ---------- */
  function addDays(d, n) { var a = d.split("-"); return new Date(Date.UTC(+a[0], a[1] - 1, +a[2] + n)).toISOString().slice(0, 10); }
  function lastDates(n) { var out = [], i; for (i = n - 1; i >= 0; i--) out.push(addDays(S.today, -i)); return out; }
  function dateLabel(d, long) {
    var a = d.split("-"), dt = new Date(+a[0], a[1] - 1, +a[2]);
    return dt.toLocaleDateString([], long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" });
  }
  function fmt(n) { return Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 }); }
  function euro(cents) { return (cents / 100).toLocaleString(undefined, { style: "currency", currency: "EUR" }); }
  function day(d) { return S.track.daily[d] || null; }
  function pick(d, key) { var r = day(d); return r && r[key] != null ? r[key] : null; }
  function sum(dates, key) { var t = 0; dates.forEach(function (d) { t += pick(d, key) || 0; }); return t; }
  function count(dates, test) { var c = 0; dates.forEach(function (d) { var r = day(d); if (r && test(r)) c++; }); return c; }
  function avg(dates, key) {
    var t = 0, c = 0;
    dates.forEach(function (d) { var v = pick(d, key); if (v != null && v > 0) { t += v; c++; } });
    return c ? t / c : null;
  }
  /** Days in a row with at least one task done. Today counts once something is done. */
  function doneDays() {
    var set = {};
    S.track.tasks.forEach(function (t) { if (!t.repeat.length && t.result === 1 && t.done) set[t.done] = 1; });
    (S.track.checks || []).forEach(function (c) { if (c[2] === 1) set[c[1]] = 1; });
    return set;
  }
  function streak() {
    var set = doneDays(), d = S.today, n = 0;
    if (!set[d]) d = addDays(d, -1);
    while (set[d] && n < 400) { n++; d = addDays(d, -1); }
    return n;
  }
  function tasksDone(dates) {
    var n = S.track.tasks.filter(function (t) { return !t.repeat.length && t.result === 1 && t.done && dates.indexOf(t.done) > -1; }).length;
    (S.track.checks || []).forEach(function (c) { if (c[2] === 1 && dates.indexOf(c[1]) > -1) n++; });
    return n;
  }

  function stats(id, list) {
    var box = $(id);
    box.textContent = "";
    list.forEach(function (x) { box.appendChild(el("div", { class: "stat" }, el("b", { text: x[0] }), el("span", { text: x[1] }))); });
  }
  /** One series over the last 14 days. The newest day and the highest day carry their number; the rest show it on hover or focus. */
  function chart(id, title, key, unit) {
    var box = $(id), dates = lastDates(14), vals = dates.map(function (d) { return pick(d, key) || 0; }), max = Math.max.apply(null, vals);
    box.textContent = "";
    box.hidden = !max;
    if (!max) return;
    var bars = el("div", { class: "bars" }), foot = el("div", { class: "bar-days", "aria-hidden": "true" }), peak = vals.indexOf(max);
    dates.forEach(function (d, i) {
      var v = vals[i], bar = el("i", { class: "cbar" });
      bar.style.height = (v ? Math.max(2, v / (max * 1.2) * 100) : 0) + "%";
      bars.appendChild(el("div", { class: "bar-col" + (d === S.today ? " today" : "") + (v && (i === peak || d === S.today) ? " show" : ""), tabindex: "0", role: "img",
        "aria-label": dateLabel(d, true) + ": " + (v ? fmt(v) + " " + unit : "nothing logged") },
        el("span", { class: "bar-val", text: v ? fmt(v) + " " + unit : "–" }), bar));
      foot.appendChild(el("span", { class: d === S.today ? "today" : "", text: String(+d.slice(8)) }));
    });
    box.appendChild(el("div", { class: "chart-head" }, el("span", { class: "label", text: title }), el("span", { class: "label", text: "Last 14 days" })));
    box.appendChild(bars); box.appendChild(foot);
  }
  function pastRows(rowsId, emptyId, dates, line) {
    var box = $(rowsId), any = false;
    box.textContent = "";
    dates.slice().reverse().forEach(function (d) {
      var r = day(d), x = r ? line(r) : null;
      if (!x) return;
      any = true;
      box.appendChild(el("div", { class: "row" }, el("div", null, el("b", { text: d === S.today ? "Today" : dateLabel(d) }), x[0] ? el("span", { text: x[0] }) : null),
        x[1] ? el("div", { class: "acts" }, el("span", { class: "amt", text: x[1] })) : null));
    });
    box.hidden = !any;
    $(emptyId).hidden = any;
  }
  function tile(view, label, value, sub, key, change) {
    var mini = el("span", { class: "mini", "aria-hidden": "true" }), week = lastDates(7), vals = week.map(function (d) { return key ? pick(d, key) || 0 : 0; }), max = Math.max.apply(null, vals);
    if (key) vals.forEach(function (v) { var i = el("i", { class: v ? "on" : "" }); i.style.height = (v && max ? Math.max(12, v / max * 100) : 6) + "%"; mini.appendChild(i); });
    return el("button", { type: "button", class: "tile", onclick: function () { go(view); } },
      el("span", { class: "label", text: label }), el("b", { text: value }), el("span", { text: sub }), change ? el("small", { class: "chg", text: change }) : null, key ? mini : null);
  }

  /* ---------- dashboard: what waits, who can help, how full your card is ---------- */
  var STOP = "with that this from have your what about some more need help someone want would like they them their make made just only also into over very good best then than when where which while been were will shall could should does doing done".split(" ");
  function words(t) {
    var out = {};
    String(t || "").toLowerCase().split(/[^a-z0-9À-ɏ]+/).forEach(function (w) {
      if (w.length < 3 || STOP.indexOf(w) > -1) return;
      out[w.length > 5 ? w.slice(0, 5) : w] = 1; // "photos" and "photo" match
    });
    return out;
  }
  function overlap(a, b) { var n = 0, k; for (k in a) if (b[k]) n++; return n; }
  function gives(p) { return [p.offering, (p.skills || []).join(" "), p.builds].join(" "); }
  function waitRow(box, label, sub, btn, fn, dot) {
    box.appendChild(el("div", { class: "wrow" }, dot ? el("i", { class: "wdot", "aria-hidden": "true" }) : null,
      el("span", { class: "wtxt" }, el("b", { text: label }), sub ? el("small", { text: sub }) : null),
      el("button", { type: "button", class: "btn small ghost", text: btn, onclick: fn })));
  }
  function renderHelpers() {
    var me = S.me, box = $("wait-list"), n = 0, k;
    box.textContent = "";
    for (k in S.latest) {
      if (!unread(k)) continue;
      if (k.indexOf("dm:") === 0) {
        var who = person(Number(k.slice(3)));
        if (who) { waitRow(box, who.name, "New direct message", "Open", (function (w) { return function () { openDM(w); }; })(who), true); n++; }
      } else if (k.indexOf("team:") === 0) {
        var tm = team(Number(k.slice(5)));
        if (tm) { waitRow(box, tm.name, "New in your team", "Open", (function (t) { return function () { openGroup(t); }; })(tm), true); n++; }
      } else if (ROOMS[k] && rank() >= (ROOMS[k].min || 0)) {
        waitRow(box, "#" + ROOMS[k].slug, "New messages", "Open", (function (r) { return function () { openHomeRoom(r); }; })(k), true); n++;
      }
    }
    (S.track.helpers || []).filter(function (h) { return h[2] === "asked"; }).forEach(function (h) {
      var t = S.track.tasks.filter(function (x) { return x.id === h[0]; })[0], p = person(h[1]);
      if (t && p) { waitRow(box, p.name + " wants to do a task", t.text, "See", function () { openSheet(t); }, true); n++; }
    });
    (S.track.jobs || []).filter(function (j) { return j.mine === "invited"; }).forEach(function (j) {
      var p = person(j.owner);
      waitRow(box, (p ? p.name : "Someone") + " sent you a task", j.text, "See", function () { go("training"); }, true); n++;
    });
    if (me.requests) { waitRow(box, me.requests + (me.requests === 1 ? " person wants" : " people want") + " to follow you", "Accept or decline", "See", function () { go("account"); }, true); n++; }
    S.teams.filter(function (t) { return t.invited && !t.mine; }).forEach(function (t) { waitRow(box, "Invite: " + t.name, "A team wants you in", "See", function () { go("teams"); }, true); n++; });
    if (!n) box.appendChild(el("p", { class: "note", text: "No new messages. You are up to date." }));
    box.appendChild(el("button", { type: "button", class: "btn small ghost", text: rank() >= 1 ? "Open the chat" : "Open the start chat", onclick: function () { openHomeRoom("roomone"); } }));
    $("wait-count").textContent = n ? String(n) : "";

    /* people who can help you, and people you can help, matched on words */
    var mb = $("match-list"), mine = words(me.seeking), myGive = words(gives(me)), they = S.people.filter(function (p) { return !p.private || p.follow === "ok"; });
    mb.textContent = "";
    var canHelp = they.map(function (p) { return { p: p, s: overlap(mine, words(gives(p))) }; }).filter(function (x) { return x.s; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3);
    var youHelp = they.map(function (p) { return { p: p, s: overlap(words(p.seeking), myGive) }; }).filter(function (x) { return x.s; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3);
    function personRow(p, line) {
      mb.appendChild(el("button", { type: "button", class: "mrow", onclick: function () { openPop(p); } }, avatar(p, "sm"), el("span", { class: "wtxt" }, el("b", { text: p.name }), el("small", { text: line }))));
    }
    if (!me.seeking && !me.offering && !(me.skills || []).length) {
      mb.appendChild(el("p", { class: "note", text: "Say what you look for and what you can do. Then we show who fits you." }));
      mb.appendChild(el("button", { type: "button", class: "btn small", text: "Fill in my card", onclick: function () { go("account"); } }));
    } else {
      if (canHelp.length) { mb.appendChild(el("span", { class: "label", text: "Can help you" })); canHelp.forEach(function (x) { personRow(x.p, x.p.offering || (x.p.skills || []).join(", ")); }); }
      if (youHelp.length) { mb.appendChild(el("span", { class: "label", text: "You can help" })); youHelp.forEach(function (x) { personRow(x.p, "Looks for: " + x.p.seeking); }); }
      if (!canHelp.length && !youHelp.length) mb.appendChild(el("p", { class: "note", text: "No match yet. Ask in the chat with #Question, or look around." }));
      mb.appendChild(el("button", { type: "button", class: "btn small ghost", text: "Ask for help in the chat", onclick: askHelp }));
    }

    /* how full your card is */
    var checks = [[!!me.av, "Add a photo"], [!!me.bio, "Write your bio"], [(me.skills || []).length > 0, "Add your skills"], [!!me.seeking, "Say what you look for"],
      [!!me.offering, "Say what you can help with"], [me.work > 0, "Show one piece of work"]];
    var done = checks.filter(function (c) { return c[0]; }).length, sl = $("strength-list");
    $("strength-count").textContent = done + " of " + checks.length;
    $("strength-fill").style.width = (done / checks.length * 100) + "%";
    sl.textContent = "";
    checks.filter(function (c) { return !c[0]; }).slice(0, 3).forEach(function (c) { waitRow(sl, c[1], "", "Do it", function () { go("account"); }); });
    $("strength-why").textContent = done === checks.length ? "Your card is full. People can find you and see what you do." : "A full card gets you found. People help who they can see.";
    if (done === checks.length) sl.appendChild(el("button", { type: "button", class: "btn small ghost", text: "See my card", onclick: function () { openPop(meAsPerson()); } }));
    $("quick").hidden = false;
  }
  function askHelp() {
    openHomeRoom("roomone");
    pickTag = "Question"; renderTagRows();
    $("compose-text").value = "I need help with: "; grow(); $("compose-text").focus();
  }
  $("qa-help").addEventListener("click", askHelp);
  $("d-money-go").addEventListener("click", function () { go("finance"); });
  $("qa-win").addEventListener("click", function () {
    openHomeRoom("roomone");
    pickTag = "Win"; renderTagRows();
    $("compose-text").value = "Win: "; grow(); $("compose-text").focus();
  });
  $("qa-photo").addEventListener("click", function () { openHomeRoom("roomone"); $("compose-file").click(); });
  $("qa-people").addEventListener("click", function () {
    if (rank() >= 1) { go("direct"); setTimeout(function () { $("people-search").focus(); }, 50); }
    else { openHomeRoom("roomone"); peopleDrawer = true; peopleWide = true; syncPeople(); }
  });

  function renderProgram() {
    var me = S.me, days = me.days || {}, grid = $("days"), i, cls, logged = 0, missed = 0, up = 0, d = me.day;
    var week = lastDates(7), month = lastDates(30), M = S.track.money;
    grid.textContent = "";
    for (i = 1; i <= 30; i++) {
      cls = "";
      if (days[i]) { cls = "done"; logged++; if (days[i].up) up++; }
      else if (me.path && i < d) { cls = "missed"; missed++; }
      if (me.path && i === d) cls += " today";
      grid.appendChild(el("span", { class: cls.trim(), text: String(i) }));
    }
    $("t-logged").textContent = String(logged);
    $("t-left").textContent = String(!me.path || d < 1 ? 30 : Math.max(0, 30 - d));
    $("t-up").textContent = String(up);
    $("t-streak").textContent = String(streak());
    $("dash-date").textContent = dateLabel(S.today, true);
    var title = $("dash-title");
    title.textContent = "";
    if (me.path && d >= 1 && d <= 30) {
      title.appendChild(el("span", { class: "pre", text: "Day" }));
      title.appendChild(el("span", { class: "n", text: String(d) }));
      title.appendChild(el("span", { class: "of", text: "of 30" }));
    } else title.textContent = !me.path || rank() >= 1 ? "Room One" : (d < 1 ? "Day one is " + dateLabel(me.start) : "Thirty days done");
    $("run-path").textContent = me.path || "No path set yet.";
    $("run-aim").textContent = me.path && me.goal ? "Goal for day 30: " + me.goal : "";
    $("runbar-fill").style.width = Math.max(0, Math.min(100, (d || 0) / 30 * 100)) + "%";
    $("run-goal").textContent = rank() >= 1 ? "You are in Room One" : (d > 30 ? "We are looking at your run" : "Room One opens after day 30");

    var sleepAvg = avg(week, "sleep"), sessions = count(week, function (r) { return r.sport > 0; }), net = M.month["in"] - M.month.out;
    var tiles = $("tiles");
    tiles.textContent = "";
    var prev = lastDates(14).slice(0, 7);
    function vs(now, then, unit) {
      if (!now && !then) return "";
      var d = now - then;
      if (Math.abs(d) < 0.01) return "Same as last week";
      return (d > 0 ? "\u2191 " : "\u2193 ") + fmt(Math.abs(d)) + unit + (d > 0 ? " more" : " less") + " than last week";
    }
    var sAvgPrev = avg(prev, "sleep");
    tiles.appendChild(tile("work", "Work", fmt(sum(week, "work")) + " h", tasksDone(week) + (tasksDone(week) === 1 ? " task" : " tasks") + " done this week", "work", vs(sum(week, "work"), sum(prev, "work"), " h")));
    tiles.appendChild(tile("sport", "Sport", String(sessions), (sessions === 1 ? "session, " : "sessions, ") + sum(week, "sport") + " min this week", "sport", vs(sum(week, "sport"), sum(prev, "sport"), " min")));
    tiles.appendChild(tile("sleep", "Sleep", sleepAvg == null ? "–" : fmt(sleepAvg) + " h", "a night, this week", "sleep", sleepAvg == null || sAvgPrev == null ? "" : vs(sleepAvg, sAvgPrev, " h")));
    tiles.appendChild(tile("finance", "Finance", euro(net), "net this month", null));

    $("join-form").hidden = !!me.path;
    $("day-form").hidden = !me.path;
    if (!me.path) {
      if (!$("join-start").value) $("join-start").value = S.today;
      $("join-start").min = S.today;
    }
    var t = day(S.today);
    $("day-note").textContent = (t && t.did ? "Saved. You can change it until midnight." : "Fill it in before midnight. Each day counts one time.")
      + (me.path && d < 1 ? " Your 30 days start on " + dateLabel(me.start) + "." : "") + (d > 30 ? " Your 30 days are done. Keep filling it in." : "");
    if (formDate !== S.today) {
      formDate = S.today;
      $("day-did").value = t ? t.did : "";
      [["day-num", "num"], ["day-sleep", "sleep"], ["day-work", "work"], ["day-sport", "sport"]].forEach(function (x) { $(x[0]).value = t && t[x[1]] != null ? t[x[1]] : ""; });
      $("day-sport-what").value = t ? t.what : "";
    }
    if (!$("money-date").value) $("money-date").value = S.today;
    $("money-date").max = S.today;
    /* the list of four things for today */
    var roll = S.gmToday || { said: 0, total: 0 }, rollText = roll.total > 1 ? " " + roll.said + " of " + roll.total + " members said GM today." : "";
    var next = S.lessons.filter(function (l) { return !l.done; })[0], T = S.todo || {};
    var gmDone = !!(t && t.gm), taskDone = !!T.task || (S.lessons.length > 0 && !next), showDone = !!T.shown, logDone = !!(t && t.did);
    function step(id, done, sub, btn) {
      $(id).className = done ? "done" : "";
      $(id + "-sub").textContent = sub;
      $(id).querySelector(".num").textContent = done ? "\u2713" : $(id).getAttribute("data-n");
      if (btn) $(btn).hidden = done;
    }
    ["st-gm", "st-task", "st-show", "st-log"].forEach(function (id, i) { $(id).setAttribute("data-n", String(i + 1)); });
    step("st-gm", gmDone, gmDone ? "Done at " + t.gm + (t.up ? ", on time." : ", later than your time.") + rollText
      : "Press the button when you get up. It posts GM in the chat for you." + (me.wake ? " Your time is " + me.wake + "." : "") + rollText, "gm-go");
    if (!me.door) {
      $("st-task").className = ""; $("st-task").querySelector(".num").textContent = "2";
      $("st-task-sub").textContent = "First pick your door: one minute, only buttons. Then you get your tasks.";
      $("st-task").hidden = false; $("next-go").hidden = false; $("next-go").textContent = "Pick my door";
      $("next-go").onclick = function () { go("training"); };
      taskDone = false;
    } else {
      var todays = overdue().concat(itemsOn(S.today)), left = todays.filter(function (x) { return x.ok === null; }).length;
      taskDone = todays.length > 0 && left === 0;
      step("st-task", taskDone, !todays.length ? "Nothing planned yet. Add what you will do today." : (taskDone ? "Done. You marked all " + todays.length + " tasks." : countLine(todays) + ". " + left + " still open."), "next-go");
      $("st-task").hidden = false;
      $("next-go").textContent = todays.length ? "Open My work" : "Plan my day";
      $("next-go").hidden = taskDone;
      $("next-go").onclick = function () { go("training"); };
    }
    step("st-show", showDone, showDone ? "Done. You wrote in the chat today." : "The button opens the chat. Write what you did, one line is enough.", "show-go");
    step("st-log", logDone, logDone ? "Done. You can change it until midnight." : "The button takes you to five short questions. Do it before midnight.", "log-jump");
    var all = [gmDone, showDone, logDone].concat(S.lessons.length ? [taskDone] : []), n = all.filter(Boolean).length;
    $("steps-count").textContent = n === all.length ? "All done today." : n + " of " + all.length + " done";
    $("today-card").hidden = !me.path;
    renderHelpers();
    $("after-card").hidden = rank() >= 1;
    if (!$("money-date").value) $("money-date").value = S.today;
    $("money-date").max = S.today;
  }
  $("join-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var path = $("join-path").value.trim(), start = $("join-start").value;
    var goal = $("join-goal").value.trim(), wake = $("join-wake").value;
    if (!path || !start || !goal || !wake) return;
    $("join-go").disabled = true;
    api("/api/path", { path: path, goal: goal, wake: wake, start: start }).then(load, fail).then(function () { $("join-go").disabled = false; });
  });
  $("day-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var val = function (id) { var v = $(id).value.trim(); return v === "" ? null : Number(v); };
    $("day-go").disabled = true;
    api("/api/day", { did: $("day-did").value.trim(), num: val("day-num"), sleep: val("day-sleep"), work: val("day-work"), sport: val("day-sport"), what: $("day-sport-what").value.trim() })
      .then(function () { setStatus(""); taskDoneAt("day"); $("day-go").textContent = "Saved"; setTimeout(function () { $("day-go").textContent = "Save my day"; }, 1600); return load(); }, fail)
      .then(function () { $("day-go").disabled = false; });
  });
  function setPreview(on) {
    preview = on;
    try { sessionStorage.setItem("ro_preview", on ? "1" : "0"); } catch (e) { /* ignore */ }
    location.hash = "training"; location.reload();
  }
  $("preview-go").addEventListener("click", function () { setPreview(true); });
  $("preview-stop").addEventListener("click", function () { setPreview(false); });
  $("show-go").addEventListener("click", function () { openHomeRoom("roomone"); $("compose-text").value = "Today I did: "; grow(); $("compose-text").focus(); });
  $("log-jump").addEventListener("click", function () { var f = $("day-did"); f.scrollIntoView({ block: "center", behavior: "smooth" }); f.focus({ preventScroll: true }); });
  $("gm-go").addEventListener("click", function () {
    $("gm-go").disabled = true;
    api("/api/room", { id: "roomone", text: "GM" }).then(load, fail).then(function () { $("gm-go").disabled = false; });
  });
  /* "Log today" on a tracker page leads to the one check-in form. */
  document.querySelector(".stage").addEventListener("click", function (ev) {
    var b = ev.target.closest("button[data-log]");
    if (!b) return;
    go("program");
    var f = $(b.getAttribute("data-log"));
    if (f && !$("day-form").hidden) { f.scrollIntoView({ block: "center" }); f.focus(); }
  });

  /* tasks: the same list on the dashboard and on the work page */
  /* ---------- My work: your own tasks, routines, goals, and people who help ---------- */
  var DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"], DAYNAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var planTab = "today", newDays = [];
  function dow(d) { var n = new Date(d + "T12:00:00Z").getUTCDay(); return n === 0 ? 7 : n; }
  function weekStart(d) { return addDays(d, 1 - dow(d)); }
  function checkOf(id, date) { var c = (S.track.checks || []).filter(function (x) { return x[0] === id && x[1] === date; })[0]; return c ? c[2] : null; }
  function itemsOn(date) {
    var out = [];
    S.track.tasks.forEach(function (t) {
      if (t.repeat.length) { if (t.repeat.indexOf(dow(date)) > -1 && date >= t.made) out.push({ t: t, date: date, ok: checkOf(t.id, date) }); }
      else if (t.due === date) out.push({ t: t, date: date, ok: t.result });
    });
    return out.sort(function (a, b) { return (a.t.at || "99") < (b.t.at || "99") ? -1 : ((a.t.at || "99") > (b.t.at || "99") ? 1 : 0); });
  }
  function overdue() { return S.track.tasks.filter(function (t) { return !t.repeat.length && t.result === null && t.due < S.today; }).map(function (t) { return { t: t, date: S.today, ok: null, late: true }; }); }
  function goalOf(id) { return (S.track.goals || []).filter(function (g) { return g.id === id; })[0]; }
  function euroOf(c) { return "€" + (c / 100).toFixed(c % 100 ? 2 : 0); }
  function helpersOf(id) { return (S.track.helpers || []).filter(function (h) { return h[0] === id; }); }
  function repeatText(r) { return r.length === 7 ? "Every day" : (r.length ? "Every " + r.map(function (d) { return DAYS[d - 1]; }).join(", ") : ""); }
  function checkTask(t, date, ok) { api("/api/plan/check", { id: t.id, date: date, ok: ok }).then(load, fail); }
  function taskRow(it) {
    var t = it.t, ok = it.ok, future = it.date > S.today, bits = [];
    if (it.late) bits.push("From " + dateLabel(t.due));
    if (t.repeat.length) bits.push(repeatText(t.repeat));
    var g = t.goal && goalOf(t.goal); if (g) bits.push(g.title);
    if (t.spots) { var inn = helpersOf(t.id).filter(function (h) { return h[2] === "ok"; }).length, asks = helpersOf(t.id).filter(function (h) { return h[2] === "asked"; }).length; bits.push(inn + " of " + t.spots + " people" + (t.price ? ", " + euroOf(t.price) + " each" : "") + (asks ? ", " + asks + " asking" : "")); }
    if (t.link) bits.push("Link"); if (t.photo) bits.push("Photo");
    return el("div", { class: "prow" + (ok === 1 ? " done" : (ok === 0 ? " miss" : "")) },
      el("button", { type: "button", class: "tick yes" + (ok === 1 ? " on" : ""), "aria-pressed": ok === 1 ? "true" : "false", "aria-label": "Done: " + t.text, title: "Done", disabled: future ? "" : null, text: "✓", onclick: function () { checkTask(t, it.date, ok === 1 ? null : true); } }),
      el("button", { type: "button", class: "tick no" + (ok === 0 ? " on" : ""), "aria-pressed": ok === 0 ? "true" : "false", "aria-label": "Not done: " + t.text, title: "Not done", disabled: future ? "" : null, text: "✕", onclick: function () { checkTask(t, it.date, ok === 0 ? null : false); } }),
      t.at ? el("span", { class: "ptime", text: t.at }) : null,
      el("button", { type: "button", class: "ptitle", onclick: function () { openSheet(t); } }, el("b", { text: t.text }), bits.length ? el("small", { text: bits.join(". ") }) : null));
  }
  function countLine(items) { var d = items.filter(function (x) { return x.ok === 1; }).length; return items.length ? d + " of " + items.length + " done" : ""; }
  function renderDash() {
    if (!$("d-task-list")) return;
    var me = S.me, today = overdue().concat(itemsOn(S.today)), later = [], ws = weekStart(S.today);
    for (var d = 1; d <= 7; d++) { var date = addDays(ws, d - 1); if (date > S.today) itemsOn(date).forEach(function (it) { later.push(it); }); }
    var box = $("d-task-list"); box.textContent = "";
    today.forEach(function (it) { box.appendChild(taskRow(it)); });
    if (later.length) {
      box.appendChild(el("span", { class: "label d-later", text: "Later this week" }));
      later.forEach(function (it) { var r = taskRow(it); r.querySelector(".ptitle small") ? r.querySelector(".ptitle small").textContent = dateLabel(it.date) + ". " + r.querySelector(".ptitle small").textContent : r.querySelector(".ptitle").appendChild(el("small", { text: dateLabel(it.date) })); box.appendChild(r); });
    }
    if (!today.length && !later.length) box.appendChild(el("p", { class: "note", text: "No tasks yet. Add what you will do this week. Small steps count." }));
    $("d-tasks-title").textContent = me.path && me.day >= 1 && me.day <= 30 ? "Day " + me.day + ": your tasks" : "Your tasks";
    $("d-tasks-count").textContent = today.length ? countLine(today) + " today" : "";

    /* what you reached on the platform */
    var set = doneDays(), doneAll = Object.keys(set).length, nTasks = 0, ws7 = [], i;
    for (i = 0; i < 7; i++) ws7.push(addDays(ws, i));
    S.track.tasks.forEach(function (t) { if (!t.repeat.length && t.result === 1) nTasks++; });
    (S.track.checks || []).forEach(function (c) { if (c[2] === 1) nTasks++; });
    var goals = (S.track.goals || []).filter(function (g) { return g.done; }).length;
    function stat(n, label) { return el("div", { class: "rstat" }, el("b", { text: String(n) }), el("span", { text: label })); }
    var r = $("d-reach"); r.textContent = "";
    [[nTasks, "Tasks done"], [tasksDone(ws7), "Done this week"], [streak(), "Days in a row"], [goals, "Goals reached"], [me.followers, me.followers === 1 ? "Person follows you" : "People follow you"], [me.helped || 0, "Jobs done for others"]]
      .forEach(function (x) { r.appendChild(stat(x[0], x[1])); });
    if (!doneAll) r.appendChild(el("p", { class: "note d-wide", text: "Mark your first task done and this starts to count." }));

    /* your balance this month */
    var M = S.track.money, mb = $("d-money"); mb.textContent = "";
    var net = M.month["in"] - M.month.out, lastNet = M.last["in"] - M.last.out;
    [[euro(M.month["in"]), "In this month"], [euro(M.month.out), "Out this month"], [euro(net), "Balance this month"], [euro(lastNet), "Last month"]].forEach(function (x) { mb.appendChild(stat(x[0], x[1])); });

    /* your teams */
    var tl = $("d-team-list"); tl.textContent = "";
    var mine = S.teams.filter(function (t) { return t.mine; });
    if (rank() < 1) tl.appendChild(el("p", { class: "note", text: "Teams open after your thirty days. Until then, get people per task under My work." }));
    else {
      mine.forEach(function (t) { waitRow(tl, t.name, t.n + (t.n === 1 ? " member" : " members"), "Open", function () { openGroup(t); }, unread("team:" + t.id)); });
      if (!mine.length) tl.appendChild(el("p", { class: "note", text: "No team yet." }));
      tl.appendChild(el("button", { type: "button", class: "btn small ghost", text: mine.length ? "All teams" : "Find or start a team", onclick: function () { go("teams"); } }));
    }
  }
  function renderTasks() {
    /* the small list of today's tasks on the dashboard and the work page */
    var items = overdue().concat(itemsOn(S.today)), boxes = document.querySelectorAll("[data-task-list]");
    for (var i = 0; i < boxes.length; i++) {
      var box = boxes[i]; box.textContent = "";
      items.forEach(function (it) { box.appendChild(taskRow(it)); });
      box.appendChild(el("p", { class: "note", text: items.length ? countLine(items) + " today." : "Nothing planned for today. Add a task." }));
    }
    renderPlan(); renderDash();
  }
  (function () {
    var forms = document.querySelectorAll("[data-task-form]");
    for (var i = 0; i < forms.length; i++) (function (f) {
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var input = f.querySelector("input"), text = input.value.trim();
        if (!text) return;
        api("/api/task", { text: text, due: S.today }).then(function () { input.value = ""; setStatus(""); taskDoneAt("todo"); return load(); }, fail);
      });
    })(forms[i]);
    var opens = document.querySelectorAll("[data-open-work]");
    for (var k = 0; k < opens.length; k++) opens[k].addEventListener("click", function () { go("training"); });
  })();

  function renderDayChips(box, chosen, onToggle) {
    box.textContent = "";
    DAYS.forEach(function (d, n) {
      var on = chosen.indexOf(n + 1) > -1;
      box.appendChild(el("button", { type: "button", class: "dchip" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false", title: DAYNAMES[n], text: d, onclick: function () { onToggle(n + 1); } }));
    });
  }
  function goalOptions(sel, current) {
    sel.textContent = "";
    sel.appendChild(el("option", { value: "", text: "No goal" }));
    (S.track.goals || []).filter(function (g) { return !g.done || g.id === current; }).forEach(function (g) {
      var o = el("option", { value: String(g.id), text: g.title + " (" + g.period + ")" }); if (g.id === current) o.selected = true; sel.appendChild(o);
    });
  }
  /* ---------- the road: where you are, what you need, and what to do now ---------- */
  var ROAD_KEY = "ro_road";
  function roadSeen(k) { try { return (JSON.parse(localStorage.getItem(ROAD_KEY) || "{}"))[k]; } catch (e) { return false; } }
  function roadMark(k) { try { var o = JSON.parse(localStorage.getItem(ROAD_KEY) || "{}"); o[k] = 1; localStorage.setItem(ROAD_KEY, JSON.stringify(o)); } catch (e) {} }
  function sayGm() { openHomeRoom("roomone"); if (!$("compose").hidden) { $("compose-text").value = "GM"; grow(); $("compose-text").focus(); } }
  function postIn(room, text) { openHomeRoom(room); if (!$("compose").hidden) { if (text) { $("compose-text").value = text; grow(); } $("compose-text").focus(); } }
  function gmToday() { var t = (S.track.tasks || []).filter(function (x) { return x.kind === "gm"; })[0]; return !!t && (S.track.checks || []).some(function (c) { return c[0] === t.id && c[1] === S.today && c[2] !== null; }); }
  function roadSteps() {
    var me = S.me;
    return [
      { k: "door", t: "Pick your work", s: "One click on what you do.", ok: !!me.door, go: "Pick", fn: startQuiz },
      { k: "day", t: "Set your day", s: "Your GM time and your daily tasks.", ok: !!me.setup, go: "Set", fn: function () { renderTraining(); } },
      { k: "gm", t: "Say GM in #room-one", s: "Every day at " + (me.wake || "your time") + ". Everyone sees who shows up.", ok: !!me.firstGm, go: "Say GM", fn: sayGm },
      { k: "profile", t: "Add a photo and a short bio", s: "People help people they can see.", ok: !!(me.av && me.bio), go: "Edit", fn: function () { go("account"); } },
      { k: "post", t: "Post in #room-one", s: "Say what you do, or what you need. Use the template.", ok: !!me.posted, go: "Post", fn: function () { openHomeRoom("roomone"); if (!$("compose").hidden) lfToggle(true); } },
      { k: "follow", t: "Follow 3 members", s: "Open a card and accept it. Your network starts here.", ok: (me.following || 0) >= 3, go: "Find", fn: function () { openHomeRoom("roomone"); } },
      { k: "link", t: "Share your link or QR code", s: "Everyone who joins through you: +" + S.rules.points.referral + " points.", ok: roadSeen("link") || (me.points && me.points.referrals > 0), go: "Show", fn: function () { roadMark("link"); openQr(); renderRoad(); } }
    ];
  }
  function dailySteps() {
    var me = S.me, open = (S.track.tasks || []).filter(function (t) { return t.repeat && t.kind !== "gm"; }).length;
    return [
      { t: "Say GM at " + (me.wake || "your time"), s: "+" + S.rules.points.gm + " points when you are on time.", ok: gmToday(), go: "Say GM", fn: sayGm },
      { t: "Do your tasks for today", s: open ? open + " daily tasks below. Tick each one." : "Add your daily tasks below.", ok: false, go: "See", fn: function () { planTab = "today"; renderPlan(); var e = $("plan-body"); if (e) e.scrollIntoView({ behavior: "smooth", block: "start" }); } },
      { t: "Help one member", s: "Answer a post in #room-one or pick up a job.", ok: false, go: "Open", fn: function () { openHomeRoom("roomone"); } },
      { t: "Post a win", s: "What you got done today, in Room One.", ok: false, go: "Post", fn: function () { postIn("roomone", "Win: "); pickTag = "Win"; renderTagRows(); } }
    ];
  }
  function renderRoad() {
    var me = S.me, R = S.rules, per = R.per, into = me.xp % per, next = per - into, d = me.day, st = streak();
    // what you have now
    var stats = $("road-stats"); stats.textContent = "";
    [["Points", me.xp.toLocaleString()], S.big30 ? ["The Big 30", d < 1 ? "Soon" : (d > 30 ? "Done" : "Day " + d + " of 30")] : ["Days here", String(Math.round(((me.points && me.points.days) || 0) / (S.rules.points.day || 1)))], ["In a row", st + (st === 1 ? " day" : " days")], ["Your network", (me.followers || 0) + " / " + (me.following || 0)]]
      .forEach(function (x) { stats.appendChild(el("div", { class: "rstat" }, el("span", { class: "label", text: x[0] }), el("b", { text: x[1] }), x[0] === "Your network" ? el("small", { class: "note", text: "followers / following" }) : null)); });
    $("lvl-n").textContent = "Level " + me.lv;
    $("lvl-sub").textContent = me.xp.toLocaleString() + " points. " + next + " more to level " + (me.lv + 1) + ".";
    $("lvl-fill").style.width = (into / per * 100) + "%";
    // where you are going
    var top = rank() >= 2;
    $("road-top-t").textContent = top ? "You made it to the top room." : "The road: level " + R.top + " opens the top room";
    $("road-top-n").textContent = top ? "" : "You: level " + me.lv + " of " + R.top + ".";
    $("road-top-fill").style.width = Math.min(100, me.lv / R.top * 100) + "%";
    // what to do now
    var steps = roadSteps(), left = steps.filter(function (x) { return !x.ok; }).length, list = $("road-list");
    var first = left > 0, rows = first ? steps : dailySteps();
    $("road-now-t").textContent = first ? "Your first steps: " + (steps.length - left) + " of " + steps.length + " done" : "Every day";
    list.textContent = "";
    var nextOne = rows.filter(function (x) { return !x.ok; })[0];
    rows.forEach(function (x) {
      list.appendChild(el("li", { class: (x.ok ? "ok" : "") + (x === nextOne ? " next" : "") },
        el("span", { class: "rmark", "aria-hidden": "true", text: x.ok ? "\u2713" : "" }),
        el("span", { class: "rtxt" }, el("b", { text: x.t }), el("small", { text: x.s })),
        x.ok ? el("span", { class: "note", text: "Done" }) : el("button", { type: "button", class: "btn small" + (x === nextOne ? "" : " ghost"), text: x.go, onclick: x.fn })));
    });
    // how you get points
    var P = R.points, ul = $("lvl-rules"); ul.textContent = "";
    [["A task done", P.task], ["GM on time", P.gm], ["A day you are here", P.day], ["A message in a chat, up to " + P.messageCap + " a day", P.message], ["A goal reached", P.goal],
      ["A job done for someone", P.job], ["Someone follows you", P.follower], ["Someone joins through your link", P.referral]]
      .forEach(function (x) { ul.appendChild(el("li", null, el("b", { text: "+" + x[1] }), " " + x[0])); });
    $("lvl-top").textContent = "Every " + per + " points is a level. " + (top ? "" : "At level " + R.top + " you move into the top room by yourself, with the others who made it there.");
  }
  /* ---------- bringing people in ---------- */
  function shareText() {
    var f = S.invite && S.invite.free;
    return "I'm in Room One: a network where you post what you need and someone who does that work picks it up. " +
      (f ? "Free for good if you join before " + f + ". " : "") + "Join me: " + myLink();
  }
  function fillShare(box) {
    box.textContent = "";
    if (!S.me.username) return;
    var t = encodeURIComponent(shareText());
    box.appendChild(el("a", { class: "btn small sh-wa", href: "https://wa.me/?text=" + t, target: "_blank", rel: "noopener noreferrer", text: "WhatsApp" }));
    box.appendChild(el("a", { class: "btn small ghost", href: "https://x.com/intent/post?text=" + t, target: "_blank", rel: "noopener noreferrer", text: "Post on X" }));
    if (navigator.share) box.appendChild(el("button", { type: "button", class: "btn small ghost", text: "Share", onclick: function () { navigator.share({ title: "Room One", text: shareText() }).catch(function () {}); } }));
    var cp = el("button", { type: "button", class: "btn small ghost", text: "Copy message" });
    cp.addEventListener("click", function () { copyText(shareText(), cp); });
    box.appendChild(cp);
  }
  function renderInvite() {
    var I = S.invite, box = $("invite");
    if (!I || !S.me.setup) { box.hidden = true; return; }
    box.hidden = false;
    $("inv-line").textContent = (I.free ? "Room One is free for good for everyone who joins before " + I.free + ". " : "") + "Everyone who joins through your link follows you, and you get +" + S.rules.points.referral + " points.";
    $("inv-n").textContent = String(I.mine);
    $("inv-n-t").textContent = (I.mine === 1 ? "person joined" : "people joined") + " through you" + (I.month ? ", " + I.month + " this month" : "");
    var sh = box.querySelector("[data-share]"); fillShare(sh);
    var qb = el("button", { type: "button", class: "btn small ghost", text: "QR code", onclick: function () { roadMark("link"); openQr(); } }); sh.appendChild(qb);
    var ol = $("inv-list"); ol.textContent = "";
    if (!I.top.length) { ol.appendChild(el("li", { class: "inv-empty" }, el("span", { class: "note", text: "Nobody yet this month. Be the first on this list." }))); return; }
    I.top.forEach(function (p, i) {
      var li = el("li", { class: p.id === S.me.id ? "me" : "" },
        el("span", { class: "inv-pos", text: String(i + 1) }), avatar({ name: p.name, av: p.av }, "small"),
        el("span", { class: "inv-who" }, el("b", { text: p.name }), p.username ? el("small", { class: "note", text: "@" + p.username }) : null),
        el("span", { class: "inv-num", text: String(p.n) }));
      if (p.id !== S.me.id) { li.tabIndex = 0; li.setAttribute("role", "button"); li.addEventListener("click", function () { openProfile(String(p.id)); }); li.addEventListener("keydown", function (e) { if (e.key === "Enter") openProfile(String(p.id)); }); }
      ol.appendChild(li);
    });
  }
  function renderBig30() {}
  function renderLevel() { renderRoad(); renderInvite(); }
  function renderPlan() {
    if (!S || !$("plan-body")) return;
    renderBig30(); renderLevel();
    var pc = $("plan-card"), P = S.me.plan;
    pc.hidden = !P; pc.textContent = "";
    if (P) {
      var bits = (PLAN[S.me.door] || PLAN.other).filter(function (f) { return P[f[0]]; }).map(function (f) { return el("span", { class: "chip", text: f[1] + ": " + P[f[0]] }); });
      if (P.goal) bits.push(el("span", { class: "chip", text: "Day 30: " + P.goal }));
      pc.appendChild(el("div", { class: "today-head" }, el("span", { class: "label", text: doorName(S.me.door) + ": your plan" }),
        el("span", { class: "acts" }, el("button", { type: "button", class: "linkbtn", text: "Edit plan", onclick: function () { editingPlan = true; renderTraining(); window.scrollTo(0, 0); } }),
          el("button", { type: "button", class: "linkbtn", text: "Add to my day", onclick: function () { editingRoutine = true; routineDraft = null; renderTraining(); window.scrollTo(0, 0); } }))));
      pc.appendChild(el("b", { class: "plan-line", text: P.line || "" }));
      pc.appendChild(el.apply(null, ["div", { class: "plan-bits" }].concat(bits)));
    }
    var tabs = document.querySelectorAll(".tab");
    for (var i = 0; i < tabs.length; i++) tabs[i].setAttribute("aria-selected", tabs[i].getAttribute("data-tab") === planTab ? "true" : "false");
    if (!$("plan-due").value) $("plan-due").value = S.today;
    renderDayChips($("plan-days"), newDays, function (d) { var at = newDays.indexOf(d); if (at > -1) newDays.splice(at, 1); else newDays.push(d); renderPlan(); });
    var gsel = $("plan-goal"), keep = gsel.value; goalOptions(gsel, Number(keep) || null);
    $("plan-goal-wrap").hidden = !(S.track.goals || []).some(function (g) { return !g.done; });

    /* goals for the week, month or year */
    var gb = $("plan-goals"); gb.textContent = "";
    if (planTab !== "today") {
      var mine = (S.track.goals || []).filter(function (g) { return g.period === planTab; });
      var list = el("div", { class: "goal-list" });
      mine.forEach(function (g) {
        list.appendChild(el("div", { class: "goal" + (g.done ? " done" : "") },
          el("button", { type: "button", class: "tick yes" + (g.done ? " on" : ""), "aria-pressed": g.done ? "true" : "false", "aria-label": "Goal reached: " + g.title, text: "✓", onclick: function () { api("/api/plan/goal/done", { id: g.id, done: !g.done }).then(load, fail); } }),
          el("b", { text: g.title }),
          el("button", { type: "button", class: "x", "aria-label": "Remove goal: " + g.title, text: "Remove", onclick: function (ev) { var b = ev.currentTarget; if (b.getAttribute("data-sure") !== "1") { b.setAttribute("data-sure", "1"); b.textContent = "Sure?"; return; } api("/api/plan/goal/delete", { id: g.id }).then(load, fail); } })));
      });
      var inp = el("input", { maxlength: "100", placeholder: "Add a goal for this " + planTab + ", like: 10 sales", "aria-label": "New goal" });
      var form = el("form", { class: "addrow goal-add" }, inp, el("button", { class: "btn ghost", type: "submit", text: "Add goal" }));
      form.addEventListener("submit", function (ev) { ev.preventDefault(); var v = inp.value.trim(); if (!v) return; api("/api/plan/goal", { title: v, period: planTab }).then(function () { inp.value = ""; return load(); }, fail); });
      gb.appendChild(el("section", { class: "card plan-card" }, el("div", { class: "today-head" }, el("h2", { text: "Goals this " + planTab }), el("span", { class: "note", text: mine.length ? mine.filter(function (g) { return g.done; }).length + " of " + mine.length + " reached" : "" })), list, form));
    }

    /* the tasks */
    var body = $("plan-body"); body.textContent = "";
    if (planTab === "today") {
      var items = overdue().concat(itemsOn(S.today)), box = el("div", { class: "plist" });
      items.forEach(function (it) { box.appendChild(taskRow(it)); });
      body.appendChild(el("section", { class: "card plan-card" }, el("div", { class: "today-head" }, el("h2", { text: "Today, " + dateLabel(S.today, true) }), el("span", { class: "note", text: countLine(items) })),
        items.length ? box : el("p", { class: "note", text: "Nothing planned for today. Add your first task above." })));
    } else if (planTab === "week") {
      var ws = weekStart(S.today), wk = el("div", { class: "week" });
      for (var d = 0; d < 7; d++) {
        var date = addDays(ws, d), its = itemsOn(date), col = el("div", { class: "wday" + (date === S.today ? " is-today" : "") }, el("div", { class: "wday-h" }, el("b", { text: DAYNAMES[d] }), el("span", { class: "note", text: countLine(its) })));
        var lst = el("div", { class: "wday-list" });
        its.forEach(function (it) { lst.appendChild(taskRow(it)); });
        if (!its.length) lst.appendChild(el("p", { class: "note", text: "Nothing planned." }));
        col.appendChild(lst);
        wk.appendChild(col);
      }
      body.appendChild(wk);
    } else {
      var from = planTab === "month" ? S.today.slice(0, 8) + "01" : S.today.slice(0, 4) + "-01-01", n = 0, yes = 0, no = 0, months = {};
      for (var day = from; day <= S.today && n < 400; day = addDays(day, 1), n++) {
        itemsOn(day).forEach(function (it) { var mo = it.date.slice(0, 7); months[mo] = months[mo] || [0, 0]; if (it.ok === 1) { yes++; months[mo][0]++; } else if (it.ok === 0) { no++; months[mo][1]++; } });
      }
      var open = S.track.tasks.filter(function (t) { return !t.repeat.length && t.result === null && t.due > S.today && (planTab === "year" ? t.due.slice(0, 4) === S.today.slice(0, 4) : t.due.slice(0, 7) === S.today.slice(0, 7)); });
      var stats = el("div", { class: "tally" }, el("div", null, el("b", { text: String(yes) }), el("span", { text: "Done" })), el("div", null, el("b", { text: String(no) }), el("span", { text: "Not done" })),
        el("div", null, el("b", { text: yes + no ? Math.round(yes / (yes + no) * 100) + "%" : "–" }), el("span", { text: "Done of all you marked" })));
      var sec = el("section", { class: "card plan-card" }, el("h2", { text: planTab === "month" ? "This month so far" : "This year so far" }), stats);
      if (planTab === "year") {
        var bars = el("div", { class: "ybars" });
        for (var mth = 1; mth <= 12; mth++) {
          var key = S.today.slice(0, 4) + "-" + ("0" + mth).slice(-2), v = months[key] || [0, 0];
          bars.appendChild(el("div", { class: "ybar" + (key === S.today.slice(0, 7) ? " now" : ""), title: v[0] + " done, " + v[1] + " not done" }, el("i", { style: "height:" + Math.min(100, v[0] * 4) + "%" }), el("span", { text: new Date(key + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }) })));
        }
        sec.appendChild(bars);
      }
      body.appendChild(sec);
      if (open.length) { var ob = el("div", { class: "plist" }); open.forEach(function (t) { ob.appendChild(taskRow({ t: t, date: t.due, ok: null })); }); body.appendChild(el("section", { class: "card plan-card" }, el("h2", { text: "Still coming" }), ob)); }
    }

    /* jobs: tasks you do for others, and tasks from people you follow */
    var jb = $("plan-jobs"); jb.textContent = "";
    var jobs = S.track.jobs || [];
    if (jobs.length) {
      var jl = el("div", { class: "jobs" });
      jobs.forEach(function (j) {
        var who = person(j.owner) || { id: j.owner, name: "A member" }, acts = el("div", { class: "acts" });
        var say = function (path, body) { api(path, body).then(load, fail); };
        if (j.mine === "ok") acts.appendChild(el("span", { class: "note", text: "You are in." }));
        if (j.mine === "ok" || j.mine === "asked") acts.appendChild(el("button", { type: "button", class: "btn ghost small", text: j.mine === "ok" ? "Leave" : "Cancel", onclick: function () { say("/api/plan/leave", { id: j.id }); } }));
        if (j.mine === "asked") acts.insertBefore(el("span", { class: "note", text: "Asked. " + who.name.split(" ")[0] + " decides." }), acts.firstChild);
        if (j.mine === "invited") { acts.appendChild(el("button", { type: "button", class: "btn small", text: "Accept", onclick: function () { say("/api/plan/answer", { id: j.id, yes: true }); } })); acts.appendChild(el("button", { type: "button", class: "btn ghost small", text: "Decline", onclick: function () { say("/api/plan/answer", { id: j.id, yes: false }); } })); }
        if (!j.mine) acts.appendChild(el("button", { type: "button", class: "btn small", text: "I want to do this", onclick: function () { say("/api/plan/ask", { id: j.id }); } }));
        var kids = [el("div", { class: "job-who" }, avatar(who, "sm"), el("span", { text: who.name + (j.mine === "invited" ? " sent you this task" : "") })), el("b", { text: j.text }),
          el("small", { text: [j.price ? euroOf(j.price) + " each" : "Price not set", j.spots ? j.taken + " of " + j.spots + " people" : "", j.due ? "Day: " + dateLabel(j.due) : ""].filter(Boolean).join(". ") })];
        if (j.photo) kids.push(el("img", { class: "job-img", src: "/api/taskphoto?id=" + j.id, alt: "", loading: "lazy" }));
        if (j.link) kids.push(el("a", { href: j.link, target: "_blank", rel: "noopener noreferrer nofollow", text: shortLink(j.link) }));
        kids.push(acts);
        jl.appendChild(el.apply(null, ["div", { class: "job" }].concat(kids)));
      });
      jb.appendChild(el("section", { class: "card plan-card" }, el("div", { class: "today-head" }, el("h2", { text: "Jobs from your network" }), el("span", { class: "note", text: "Tasks people you follow want help with" })), jl));
    }

    /* ideas from your door: one tap adds it as your own task for today */
    var ideas = (S.lessons || []).filter(function (l) { return l.topic !== "General"; }), il = $("idea-list");
    $("plan-ideas").hidden = !ideas.length; il.textContent = "";
    ideas.forEach(function (l) { il.appendChild(el("button", { type: "button", class: "chip idea", text: "+ " + l.title, onclick: function () { api("/api/task", { text: l.title, due: S.today }).then(function () { setStatus("Added for today: " + l.title + "."); return load(); }, fail); } })); });
  }
  (function () {
    var tabs = document.querySelectorAll(".tab");
    for (var i = 0; i < tabs.length; i++) tabs[i].addEventListener("click", function (ev) { planTab = ev.currentTarget.getAttribute("data-tab"); renderPlan(); });
    $("plan-add").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var text = $("plan-text").value.trim();
      if (!text) { $("plan-text").focus(); return; }
      api("/api/task", { text: text, due: $("plan-due").value || S.today, repeat: newDays, goal: $("plan-goal").value || null }).then(function () {
        $("plan-text").value = ""; newDays = []; setStatus(""); return load();
      }, fail);
    });
  })();

  /* the panel of one task: change it, add a link or photo, and get people for it */
  var sheetTask = null;
  function openSheet(t) { sheetTask = t; popBack = document.activeElement; renderSheet(); $("tsheet").hidden = false; syncShade(); $("ts-close").focus(); }
  function closeSheet() { if ($("tsheet").hidden) return; $("tsheet").hidden = true; sheetTask = null; syncShade(); }
  $("ts-close").addEventListener("click", closeSheet);
  function renderSheet() {
    var t = sheetTask; if (!t) return;
    var cur = S.track.tasks.filter(function (x) { return x.id === t.id; })[0]; if (cur) t = sheetTask = cur;
    var b = $("ts-body"); b.textContent = "";
    var days = t.repeat.slice();
    var title = el("input", { maxlength: "140", value: t.text, "aria-label": "Task" });
    var due = el("input", { type: "date", value: t.due }), atIn = el("input", { type: "time", value: t.at || "" });
    var chips = el("span", { class: "daychips" });
    var draw = function () { renderDayChips(chips, days, function (d) { var at = days.indexOf(d); if (at > -1) days.splice(at, 1); else days.push(d); draw(); }); };
    draw();
    var goal = el("select"); goalOptions(goal, t.goal);
    var link = el("input", { maxlength: "200", value: t.link, placeholder: "https://", autocapitalize: "none", spellcheck: "false" });
    var spots = el("input", { type: "number", min: "0", max: "20", step: "1", value: t.spots ? String(t.spots) : "", placeholder: "0" });
    var price = el("input", { type: "text", inputmode: "decimal", value: t.price ? String(t.price / 100) : "", placeholder: "Example: 25" });
    var finished = t.result !== null && !t.repeat.length;
    if (finished) { spots.disabled = true; price.disabled = true; }
    b.appendChild(el("label", { class: "field" }, el("span", { class: "label", text: "Task" }), title));
    b.appendChild(el("div", { class: "pair" }, el("label", { class: "field" }, el("span", { class: "label", text: "Day" }), due), el("label", { class: "field" }, el("span", { class: "label", text: t.kind === "gm" ? "Your GM time" : "Time" }), atIn)));
    b.appendChild(el("label", { class: "field" }, el("span", { class: "label", text: "Goal" }), goal));
    b.appendChild(el("div", { class: "field" }, el("span", { class: "label", text: "Every week on (for a routine)" }), chips));
    b.appendChild(el("label", { class: "field" }, el("span", { class: "label", text: "Link (a video, a document, a shop)" }), link));
    var phRow = el("div", { class: "ts-photo" });
    if (t.photo) phRow.appendChild(el("img", { src: "/api/taskphoto?id=" + t.id + "&v=" + Date.now(), alt: "Photo of this task" }));
    var file = el("input", { type: "file", accept: "image/*" });
    file.addEventListener("change", function () {
      var f = file.files && file.files[0]; if (!f) return;
      setStatus("Uploading the photo…");
      shrink(f).then(function (r) { var fd = new FormData(); fd.append("id", t.id); fd.append("w", r.w); fd.append("h", r.h); fd.append("file", r.blob, "task.jpg"); return postForm("/api/plan/photo", fd); })
        .then(function () { setStatus("Photo added."); return load(); }).then(renderSheet, fail);
    });
    phRow.appendChild(el("label", { class: "btn ghost small file-btn", text: t.photo ? "Change photo" : "Add a photo" }, file));
    if (t.photo) phRow.appendChild(el("button", { type: "button", class: "btn ghost small", text: "Remove photo", onclick: function () { api("/api/plan/photo/remove", { id: t.id }).then(load).then(renderSheet, fail); } }));
    b.appendChild(phRow);

    b.appendChild(el("h3", { class: "ts-sub", text: "Get people for this task" }));
    b.appendChild(el("p", { class: "note", text: "Say how many people you need and what you pay each. People who follow you can say yes. You decide who does it. You can change the price until the task is done." }));
    b.appendChild(el("div", { class: "pair" }, el("label", { class: "field" }, el("span", { class: "label", text: "People needed" }), spots), el("label", { class: "field" }, el("span", { class: "label", text: "Price per person (€)" }), price)));
    var hs = helpersOf(t.id);
    if (hs.length) {
      var hl = el("div", { class: "helpers" });
      hs.forEach(function (h) {
        var p = person(h[1]) || { id: h[1], name: "A member" }, acts = el("span", { class: "acts" });
        if (h[2] === "asked") { acts.appendChild(el("button", { type: "button", class: "btn small", text: "Accept", onclick: function () { api("/api/plan/answer", { id: t.id, member: h[1], yes: true }).then(load).then(renderSheet, fail); } })); acts.appendChild(el("button", { type: "button", class: "btn ghost small", text: "Decline", onclick: function () { api("/api/plan/answer", { id: t.id, member: h[1], yes: false }).then(load).then(renderSheet, fail); } })); }
        else acts.appendChild(el("button", { type: "button", class: "btn ghost small", text: "Remove", onclick: function () { api("/api/plan/leave", { id: t.id, member: h[1] }).then(load).then(renderSheet, fail); } }));
        hl.appendChild(el("div", { class: "wrow" }, avatar(p, "sm"), el("span", { class: "wtxt" }, el("b", { text: p.name }), el("small", { text: h[2] === "ok" ? "Does it" : (h[2] === "asked" ? "Wants to do it" : "Sent, waiting for a yes") })), acts));
      });
      b.appendChild(hl);
    }
    /* send it to someone who follows you */
    var fol = (S.me.followerIds || []).map(person).filter(Boolean).filter(function (p) { return !hs.some(function (h) { return h[1] === p.id; }); });
    if (fol.length && !finished) {
      var who = el("select", { "aria-label": "Send to" }); who.appendChild(el("option", { value: "", text: "Send to someone who follows you" }));
      fol.forEach(function (p) { who.appendChild(el("option", { value: String(p.id), text: p.name + (p.username ? " (@" + p.username + ")" : "") })); });
      b.appendChild(el("div", { class: "addrow" }, who, el("button", { type: "button", class: "btn ghost", text: "Send", onclick: function () {
        if (!who.value) return;
        api("/api/plan/invite", { id: t.id, member: Number(who.value) }).then(function () { setStatus("Sent. They see it under My work."); return load(); }).then(renderSheet, fail);
      } })));
    } else if (!fol.length && !finished) b.appendChild(el("p", { class: "note", text: "Nobody follows you yet. People who accept your card can get your tasks." }));

    var save = el("button", { type: "button", class: "btn", text: "Save" });
    save.addEventListener("click", function () {
      api("/api/plan/edit", { id: t.id, text: title.value, due: due.value, repeat: days, goal: goal.value || null, link: link.value, spots: spots.value || 0, price: price.value, at: atIn.value }).then(function () { setStatus("Saved."); closeSheet(); return load(); }, fail);
    });
    var del = el("button", { type: "button", class: "btn ghost", text: "Delete task" });
    del.addEventListener("click", function () { if (del.getAttribute("data-sure") !== "1") { del.setAttribute("data-sure", "1"); del.textContent = "Press again to delete"; return; } api("/api/task/delete", { id: t.id }).then(function () { closeSheet(); return load(); }, fail); });
    var post = el("button", { type: "button", class: "btn ghost", text: "Post in the chat" });
    post.addEventListener("click", function () {
      var n = Number(spots.value) || 1, pr = price.value.trim();
      api("/api/plan/edit", { id: t.id, text: title.value, due: due.value, repeat: days, goal: goal.value || null, link: link.value, spots: n, price: pr }).then(function () {
        closeSheet(); return load();
      }).then(function () {
        openHomeRoom("roomone"); pickTag = "Job"; renderTagRows();
        $("compose-text").value = "I'm looking for " + n + (n === 1 ? " person" : " people") + " for: " + title.value.trim() + "." + (pr ? " €" + pr + " each." : "") + " Accept my card and say yes under My work."; grow(); $("compose-text").focus();
      }, fail);
    });
    b.appendChild(el("div", { class: "acts ts-acts" }, save, post, del));
  }
  function renderTrackers() {
    var week = lastDates(7), month = lastDates(30), M = S.track.money;
    var s7 = avg(week, "sleep"), s30 = avg(month, "sleep");
    stats("work-stats", [[fmt(sum(week, "work")) + " h", "Worked this week"], [String(tasksDone(week)), "Tasks done this week"], [count(month, function (r) { return !!r.did; }) + " of 30", "Days logged"]]);
    chart("work-chart", "Hours worked", "work", "h");
    pastRows("work-rows", "work-empty", month, function (r) { return r.did ? [r.did + (r.num != null ? " Number: " + fmt(r.num) + "." : ""), r.work != null ? fmt(r.work) + " h" : ""] : null; });

    stats("sport-stats", [[String(count(week, function (r) { return r.sport > 0; })), "Sessions this week"], [sum(week, "sport") + " min", "Moved this week"], [String(count(month, function (r) { return r.sport > 0; })), "Sessions in 30 days"]]);
    chart("sport-chart", "Minutes of sport", "sport", "min");
    pastRows("sport-rows", "sport-empty", month, function (r) { return r.sport > 0 ? [r.what || "", r.sport + " min"] : null; });

    stats("sleep-stats", [[s7 == null ? "–" : fmt(s7) + " h", "A night, this week"], [s30 == null ? "–" : fmt(s30) + " h", "A night, last 30 days"], [count(week, function (r) { return r.up; }) + " of 7", "Up on time this week"]]);
    chart("sleep-chart", "Hours of sleep", "sleep", "h");
    pastRows("sleep-rows", "sleep-empty", month, function (r) { return r.sleep != null || r.up ? [r.up ? "Up on time" : "", r.sleep != null ? fmt(r.sleep) + " h" : ""] : null; });

    var inn = M.month["in"], out = M.month.out, split = $("money-split"), box = $("money-rows");
    stats("money-stats", [[euro(inn), "In this month"], [euro(out), "Out this month"], [euro(inn - out), "Net this month"], [euro(M.last["in"] - M.last.out), "Net last month"]]);
    split.hidden = !(inn + out);
    split.textContent = "";
    if (inn + out) {
      var a = el("i", { class: "in" }), b = el("i", { class: "out" });
      a.style.flexGrow = String(inn); b.style.flexGrow = String(out);
      split.setAttribute("role", "img");
      split.setAttribute("aria-label", "In " + euro(inn) + ", out " + euro(out));
      split.appendChild(el("div", { class: "split-bar" }, inn ? a : null, out ? b : null));
      split.appendChild(el("div", { class: "split-key" }, el("span", null, el("i", { class: "in" }), "In " + euro(inn)), el("span", null, el("i", { class: "out" }), "Out " + euro(out))));
    }
    box.textContent = "";
    M.entries.forEach(function (e) {
      box.appendChild(el("div", { class: "row" },
        el("div", null, el("b", { text: e.note || (e.kind === "in" ? "Money in" : "Money out") }), el("span", { text: dateLabel(e.date) })),
        el("div", { class: "acts" }, el("span", { class: "amt", text: (e.kind === "in" ? "+ " : "− ") + euro(e.cents) }),
          el("button", { type: "button", class: "link", text: "Remove", "aria-label": "Remove line: " + (e.note || e.kind) + " " + euro(e.cents), onclick: function () { api("/api/money/delete", { id: e.id }).then(load, fail); } }))));
    });
    box.hidden = !M.entries.length;
    $("money-empty").hidden = M.entries.length > 0;
  }
  $("money-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    $("money-go").disabled = true;
    api("/api/money", { kind: $("money-kind").value, amount: $("money-amount").value, note: $("money-note").value.trim(), date: $("money-date").value }).then(function () {
      $("money-amount").value = ""; $("money-note").value = ""; setStatus("");
      return load();
    }, fail).then(function () { $("money-go").disabled = false; });
  });

  /* ---------- chat ---------- */
  function closeChat() {
    if (chat.timer) { clearInterval(chat.timer); chat.timer = null; }
    chat.room = null; chat.msgs = []; chat.last = 0; chat.polls = 0; chat.members = null; chat.locked = false;
  }
  /** A room or page of a later level: say when it opens, ask the server nothing. */
  function lockedPage(name, key, title, sub) {
    closeChat();
    showView("chat");
    chat.locked = true;
    current = key;
    setBar("", name, "");
    setSpace("home");
    $("pin").hidden = true; $("msgs").hidden = true; $("compose").hidden = true; $("lockbox").hidden = false; $("lock-pay").hidden = true;
    $("lock-title").textContent = title || "Opens after your thirty days.";
    $("lock-sub").textContent = sub || "Say GM, show your work and log every day. " + name + " is waiting for you.";
    syncPeople(); renderUnread();
  }
  var pinOpen = true;
  try { pinOpen = localStorage.getItem("ro_pin") !== "0"; } catch (e) { /* ignore */ }
  $("pin").addEventListener("toggle", function () { if ($("pin").hidden) return; pinOpen = $("pin").open; try { localStorage.setItem("ro_pin", pinOpen ? "1" : "0"); } catch (e) { /* ignore */ } });
  function openRoom(room) {
    $("b30-intro").hidden = true;
    closeChat();
    showView("chat");
    chat.room = room;
    current = room.key;
    setBar(room.glyph, room.slug, room.sub);
    setSpace(room.space);
    setHash(room.hash);
    if (room.space === "home") lastHome = { room: room.id };
    $("msgs").textContent = "";
    $("lockbox").hidden = true; $("msgs").hidden = false; $("compose").hidden = false;
    $("pin").hidden = room.id !== "start" || !S.big30;
    var homeTab = room.id === "roomone" || room.id === "wins";
    $("hometabs").hidden = true; $("story").hidden = room.id !== "roomone";
    $("plus").hidden = true; closeActs();
    $("v-chat").classList.toggle("home", room.id === "roomone"); $("v-chat").classList.remove("posting");
    var seenHow = false; try { seenHow = localStorage.getItem("ro_how") === "1"; } catch (e) { /* ignore */ }
    renderPush();
    $("how").hidden = true; $("kinds").hidden = room.id !== "roomone";
    $("ffilter").hidden = room.id !== "roomone"; $("hdash").hidden = room.id !== "roomone"; $("deal-open").hidden = room.kind !== "dm"; openDealBox(false);
    chat.deals = []; chat.dealKey = "";
    renderGoal();
    document.querySelector(".bar").classList.toggle("is-home", room.id === "roomone");
    if (room.id === "roomone") $("filterbar").hidden = true;
    $("compose-text").placeholder = room.id === "roomone" ? "What do you need, or what do you want to say?" : $("compose-text").placeholder;
    if (homeTab) {
      setBar("", "Home", "");
      var hb = document.querySelectorAll("#hometabs button");
      for (var hi = 0; hi < hb.length; hi++) hb[hi].setAttribute("aria-current", hb[hi].getAttribute("data-home") === room.id ? "page" : "false");
    }
    var tagged = room.kind !== "dm";
    $("tagbar").hidden = true; $("filterbar").hidden = !tagged; $("tag-open").hidden = true; $("tag-open").setAttribute("aria-expanded", "false");
    if (room.who) { var g = $("bar-glyph"); g.textContent = ""; g.appendChild(avatar(room.who, "sm")); g.hidden = false; g.classList.add("has-av"); } else $("bar-glyph").classList.remove("has-av");
    pickTag = room.id === "roomone" ? "Need" : ""; showTag = ""; renderTagRows();
    if (room.id === "start") $("pin").open = pinOpen;
    $("compose-text").value = ""; grow(); clearShot(); setTaskBar(); lfToggle(false);
    $("compose-text").placeholder = room.id === "roomone" ? "What needs to get done? By when, and for how much?" : "Message " + room.name;
    $("compose-text").setAttribute("aria-label", "Message " + room.name);
    peopleDrawer = false;
    syncPeople(); renderUnread();
    poll(true);
    chat.timer = setInterval(function () { poll(false); }, 3000);
    if (!narrow()) $("compose-text").focus();
  }
  /* The first time a new member opens #start, they read what The Big 30 is. */
  function introSeen() { try { return localStorage.getItem("ro_b30") === "1"; } catch (e) { return false; } }
  function showIntro(on) {
    $("b30-intro").hidden = !on;
    $("msgs").hidden = on; $("compose").hidden = on; $("pin").hidden = on || $("pin").hidden; $("tagbar").hidden = on || $("tagbar").hidden;
    var bar = document.querySelector(".filterbar"); if (bar) bar.hidden = on;
    if (on) {
      var me = S.me, pb = $("b30-price"), eu = "\u20ac" + Math.round((me.price || 10000) / 100);
      pb.textContent = "";
      pb.appendChild(el("h2", { text: me.freeForever ? "Your account is free, for good" : "Your membership" }));
      pb.appendChild(el("p", { text: me.freeForever
        ? "You joined while Room One was free. You never pay for it. New members pay " + eu + " a month."
        : "Membership is " + eu + " a month. Cancel any month from your account." }));
      $("b30-intro").scrollTop = 0;
    }
  }
  $("b30-go").addEventListener("click", function () {
    try { localStorage.setItem("ro_b30", "1"); } catch (e) { /* private mode */ }
    showIntro(false); $("msgs").scrollTop = $("msgs").scrollHeight; $("compose-text").focus();
  });
  function openHomeRoom(id) {
    var r = ROOMS[id];
    if (!r || (r.min >= 2 && rank() < r.min)) return go("program");
    if (rank() < r.min) return lockedPage("#" + r.slug, "room:" + id);
    openRoom({ id: id, kind: "room", key: "room:" + id, glyph: "#", slug: r.slug, name: "#" + r.slug, sub: r.sub, space: "home", hash: "r/" + id, hello: r.hello });
    if (id === "start" && rank() < 1 && !introSeen()) showIntro(true);
  }
  function openDM(p) {
    openRoom({ id: "dm:" + p.id, kind: "dm", key: "dm:" + p.id, glyph: "@", slug: p.name, name: "@" + (p.username || p.name), sub: "Only the two of you can read this.", space: "dm", hash: "dm/" + p.id,
      hello: "This is the start of your messages with " + p.name + ".", who: p });
  }
  function openGroup(t) {
    openRoom({ id: "team:" + t.id, kind: "group", key: "g:" + t.id, glyph: "#", slug: "chat", name: t.name, sub: t.about || (t.open ? "Open team" : "Invite only"), space: "g:" + t.id, hash: "g/" + t.id,
      hello: "Welcome to " + t.name + "." });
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
        chat.locked = true;
        $("lockbox").hidden = false; $("msgs").hidden = true; $("compose").hidden = true; $("pin").hidden = true;
        $("lock-title").textContent = j.why === "pay" ? "You are invited." : "Opens after your thirty days.";
        $("lock-sub").textContent = j.why === "pay" ? "Start your membership to enter." : "Say GM, show your work and log every day. The next room is waiting for you.";
        $("lock-pay").hidden = j.why !== "pay";
        syncPeople();
        return;
      }
      if (j.members) { chat.members = j.members; if (!$("people").hidden) renderPeople(); }
      if (full) chat.msgs = j.messages; else chat.msgs = chat.msgs.concat(j.messages);
      if (chat.msgs.length) { chat.last = chat.msgs[chat.msgs.length - 1].id; markSeen(room.id, chat.last); }
      var oc = j.onit ? JSON.stringify(j.onit) : "", ochanged = j.onit && oc !== chat.onitKey;
      if (j.onit) { chat.onit = j.onit; chat.onitKey = oc; }
      if (j.changed) {
        var ck = JSON.stringify(j.changed), byId = {};
        j.changed.forEach(function (c) { byId[c.id] = c; });
        if (ck !== chat.changedKey || full) {
          chat.msgs.forEach(function (mm) { var c = byId[mm.id]; if (c) { mm.text = c.text; mm.closed = c.closed; mm.edited = c.edited; } else if (!full) { mm.closed = null; } });
          if (ck !== chat.changedKey) ochanged = true;
          chat.changedKey = ck;
        }
      }
      var dk = j.deals ? JSON.stringify(j.deals) : "", dchanged = j.deals && dk !== chat.dealKey;
      if (j.deals) { chat.deals = j.deals; chat.dealKey = dk; }
      if (dchanged && !full && !j.messages.length) renderMsgs(false);
      if (full || j.messages.length || ochanged) renderMsgs(full && chat.polls === 1);
      if (room.id === "roomone" && (full || j.messages.length)) saveCache();
    }, function () { chat.busy = false; });
  }
  /** Text with its web links made clickable: links, payment requests, anything with an address. */
  function linked(box, text) {
    var re = /\b((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]])/gi, at = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > at) box.appendChild(document.createTextNode(text.slice(at, m.index)));
      var href = /^https?:/i.test(m[1]) ? m[1] : "https://" + m[1];
      box.appendChild(el("a", { href: href, target: "_blank", rel: "noopener noreferrer nofollow", class: "mlink", text: m[1].replace(/^https?:\/\//i, ""), onclick: function (e) { e.stopPropagation(); } }));
      at = m.index + m[1].length;
    }
    if (at < text.length) box.appendChild(document.createTextNode(text.slice(at)));
  }
  function ago(ts) {
    var d = Date.now() - ts, m = Math.floor(d / 60000);
    if (m < 1) return "now"; if (m < 60) return m + "m"; var h = Math.floor(m / 60); if (h < 24) return h + "h";
    var dd = Math.floor(h / 24); return dd < 7 ? dd + "d" : new Date(ts).toLocaleDateString([], { day: "numeric", month: "short" });
  }
  function sameDay(a, b) { var x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); }
  function clock(ts) { return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }
  function dayLabel(ts) {
    var now = Date.now();
    if (sameDay(ts, now)) return "Today";
    if (sameDay(ts, now - 86400000)) return "Yesterday";
    return new Date(ts).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  }
  /* Home reads like X: one post per message, newest on top, with a reply that opens a chat with the writer. */
  function renderFeed(jump) {
    renderDash();
    var box = $("msgs"), keep = jump ? 0 : box.scrollTop;
    box.textContent = ""; box.classList.add("feed");
    var shown = withPending(chat.msgs).slice().reverse().filter(function (m) { return !isBlocked(m.member) && (!feedFilter || KIND[m.tag] === feedFilter); });
    if (!shown.length) box.appendChild(el("p", { class: "feed-empty", text: feedFilter === "bounty" ? "No missions yet. Post one: a reward for an intro, a client or a job done." : feedFilter === "done" ? "No wins yet. Post what you got done." : feedFilter === "need" ? "No open jobs right now." : "Nothing to do yet. Post what needs doing." }));
    shown.forEach(function (m) {
      var who = person(m.member) || { id: m.member, name: m.name, username: m.username, level: 0, gone: true };
      var mine = m.member === S.me.id, open = who.gone ? null : function () { openPop(who); };
      var kind = KIND[m.tag] || "", oi = (chat.onit || {})[m.id];
      var row = el("article", { class: "post" + (kind ? " k-" + kind : "") });
      row.appendChild(el("button", { type: "button", class: "post-av", "aria-label": "Profile of " + m.name, onclick: open, disabled: who.gone ? "" : null }, avatar(who.gone ? { name: m.name } : who, "md")));
      var main = el("div", { class: "post-main" });
      main.appendChild(el("header", null,
        el("button", { type: "button", class: "post-name", text: m.name, onclick: open, disabled: who.gone ? "" : null }),
        who.owner ? el("span", { class: "post-badge", "aria-label": "Owner", title: "Owner" }) : null,
        el("span", { class: "post-meta", text: (who.username ? "@" + who.username + " · " : "") + (m.pend ? "now" : ago(m.ts)) + (m.edited ? " · edited" : "") })));
      if (kind) main.appendChild(el("span", { class: "kind", text: KIND_LABEL[kind] }));
      if (m.text || (m.tag && !kind)) { var bp = el("p", { class: "post-text" }, m.tag && !kind ? el("span", { class: "tg tg-in", text: "#" + m.tag }) : null); linked(bp, m.text || ""); main.appendChild(bp); }
      var closed = !!m.closed;
      if (closed && kind && kind !== "done") { row.classList.add("is-closed"); main.appendChild(el("span", { class: "speed closed" }, icn("check"), "Closed" + (oi ? " · " + (oi.n === 1 ? "1 was on it" : oi.n + " were on it") : ""))); }
      else if ((kind === "need" || kind === "bounty") && !m.pend) main.appendChild(el("span", { class: "speed" + (oi ? " taken" : "") }, el("i"), oi ? (oi.n === 1 ? "1 on it" : oi.n + " on it") + " · first in " + spanOf(oi.first - m.ts) : "Open · " + ago(m.ts) + " waiting"));
      if (m.pend) main.appendChild(pendLine(m));
      if (m.photo) {
        var src = "/api/photo?id=" + m.photo;
        main.appendChild(el("button", { type: "button", class: "post-photo", "aria-label": "Open photo from " + m.name, onclick: function () { openPhoto(src, "Photo from " + m.name); } }, el("img", { src: src, alt: "Photo from " + m.name, loading: "lazy", width: m.pw || null, height: m.ph || null })));
      }
      var acts = el("div", { class: "post-acts" });
      if (!mine && !who.gone && rank() >= 1 && kind !== "done" && !closed) {
        var mineOn = oi && oi.me;
        var on = el("button", { type: "button", class: "onit" + (mineOn ? " is-on" : ""), text: mineOn ? "You're on it" : (kind === "offer" ? "I want this" : kind === "bounty" ? "I'll take it" : "I'm on it"), disabled: mineOn ? "" : null });
        on.addEventListener("click", function () {
          on.disabled = true; on.textContent = "Sending…";
          api("/api/onit", { id: m.id }).then(function () { setStatus("Sent. " + String(m.name).split(" ")[0] + " knows you're on it. Work it out in Messages."); poll(true); load().catch(function () {}); }, function (e) { on.disabled = false; on.textContent = "I'm on it"; fail(e); });
        });
        acts.appendChild(on);
      }
      if (!mine && !who.gone && rank() >= 1) acts.appendChild(el("button", { type: "button", class: "pa", "aria-label": "Reply to " + m.name + " in a chat", onclick: function () {
        openDM(who); var said = String(m.text || "").replace(/\s+/g, " ").trim();
        $("compose-text").value = said ? "Re: \"" + (said.length > 60 ? said.slice(0, 57) + "…" : said) + "\" " : ""; grow(); if (!narrow()) $("compose-text").focus();
      } }, ICON_REPLY()));
      if (!mine && !who.gone) acts.appendChild(el("button", { type: "button", class: "pa", "aria-label": "Card of " + m.name, onclick: open }, ICON_CARD()));
      if (acts.childNodes.length) main.appendChild(acts);
      if (!mine && !who.gone) main.querySelector("header").appendChild(el("button", { type: "button", class: "post-more", "aria-label": "Report or block", text: "···", onclick: function () { safetyMenu(who, m.id); } }));
      if ((mine || S.me.admin) && !m.pend) {
        main.querySelector("header").appendChild(el("button", { type: "button", class: "post-more", "aria-label": "Edit, close or delete", text: "···", onclick: function () { postMenu(m, kind); } }));
        if (mine && (kind === "need" || kind === "bounty" || kind === "offer") && oi && !closed) acts.appendChild(el("button", { type: "button", class: "btn small ghost close-post", text: "Mark done", onclick: function () { closePost(m, true); } }));
      }
      row.appendChild(main);
      box.appendChild(row);
    });
    box.scrollTop = keep;
  }
  function closePost(m, close) {
    api("/api/message/close", { id: m.id, open: !close }).then(function () {
      m.closed = close ? Date.now() : null; renderMsgs(false);
      setStatus(close ? "Closed. It stays in the feed as done." : "Open again.", "ok");
    }, fail);
  }
  function postMenu(m, kind) {
    var items = [];
    if (kind && kind !== "done") items.push(m.closed
      ? { label: "Open it again", icon: "bolt", sub: "People can jump on it again", fn: function () { closePost(m, false); } }
      : { label: "Mark done", icon: "check", sub: "Close it. Nobody can jump on it anymore", fn: function () { closePost(m, true); } });
    items.push({ label: "Edit text", icon: "pen", fn: function () { editPost(m); } });
    items.push({ label: "Delete", icon: "shield", danger: true, sub: "Gone for everyone", keep: true, fn: function () {
      openMenu("Delete this post?", [{ label: "Delete", danger: true, fn: function () { api("/api/message/delete", { id: m.id }).then(function () { setStatus("Deleted.", "ok"); poll(true); }, fail); } }]);
    } });
    openMenu("Your post", items);
  }
  function editPost(m) {
    var ta = el("textarea", { rows: "4", maxlength: "2000", "aria-label": "Text" }); ta.value = m.text || "";
    var form = el("form", { class: "ms-form" }, ta, el("div", { class: "acts" }, el("button", { type: "submit", class: "btn small", text: "Save" })));
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      api("/api/message/edit", { id: m.id, text: ta.value }).then(function () { m.text = ta.value.trim(); m.edited = Date.now(); closeMenu(); renderMsgs(false); setStatus("Saved.", "ok"); }, fail);
    });
    openMenu("Edit post", [], form);
  }
  var KIND = { Need: "need", Job: "need", Offer: "offer", Done: "done", Win: "done", Bounty: "bounty" };
  var KIND_LABEL = { need: "Needs doing", offer: "Can do", done: "Done", bounty: "Mission" };
  function spanOf(ms) { var m = Math.max(1, Math.round(ms / 60000)); if (m < 60) return m + "m"; var h = Math.round(m / 60); return h < 48 ? h + "h" : Math.round(h / 24) + "d"; }
  function svgI(d) { var n = document.createElementNS("http://www.w3.org/2000/svg", "svg"); n.setAttribute("viewBox", "0 0 24 24"); n.setAttribute("aria-hidden", "true"); var p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); n.appendChild(p); return n; }
  function ICON_REPLY() { return svgI("M4 5.5h16v10H9.5L5 19.5v-4H4z"); }
  function ICON_CARD() { return svgI("M3.5 6h17v12h-17zM7 10h5M7 13.5h8"); }
  function renderMsgs(jump) {
    if (chat.room && chat.room.id === "roomone") return renderFeed(jump);
    $("msgs").classList.remove("feed");
    var box = $("msgs"), stick = jump || box.scrollHeight - box.scrollTop - box.clientHeight < 80, room = chat.room, prev = null;
    box.textContent = "";
    if (chat.msgs.length < 100) {
      box.appendChild(el("div", { class: "start" },
        room.who ? avatar(room.who, "big") : el("span", { class: "av big", text: room.glyph, "aria-hidden": "true" }),
        el("b", { text: room.hello }),
        el("span", { text: chat.msgs.length ? room.sub : "No word yet. Say the first one." })));
    }
    var shown = withPending(chat.msgs).filter(function (m) { return !isBlocked(m.member) && (!showTag || m.tag === showTag); });
    if (showTag && !shown.length) box.appendChild(el("p", { class: "empty", style: "padding:20px 24px", text: "No messages with #" + showTag + " yet." }));
    var dm = room.kind === "dm";
    shown.forEach(function (m, n) {
      var who = person(m.member) || { id: m.member, name: m.name, username: m.username, level: 0, gone: true };
      var mine = m.member === S.me.id, nx = shown[n + 1];
      if (!prev || !sameDay(prev.ts, m.ts)) box.appendChild(el("div", { class: "day", text: dayLabel(m.ts) }));
      if (m.tag === "DealUp") { box.appendChild(el("div", { class: "dealup" }, icn("deal"), el("span", { text: (mine ? "You " : firstName(who) + " ") + m.text.charAt(0).toLowerCase() + m.text.slice(1) }))); prev = { member: -1, ts: m.ts }; return; }
      var dl = m.tag === "DealCard" ? dealFor(m) : null;
      if (dl) { box.appendChild(el("div", { class: "msg dealmsg" + (mine ? " mine" : " theirs") }, dealCard(dl))); prev = { member: -1, ts: m.ts }; return; }
      var first = !prev || prev.member !== m.member || m.ts - prev.ts > 7 * 60000 || !sameDay(prev.ts, m.ts);
      var last = !nx || nx.member !== m.member || nx.ts - m.ts > 7 * 60000 || !sameDay(nx.ts, m.ts);
      var open = who.gone ? null : function () { openPop(who); };
      var row = el("div", { class: "msg bub" + (mine ? " mine" : " theirs") + (first ? " first" : "") + (last ? " last" : "") });
      var body = el("div", { class: "msg-body" });
      // their face next to the last bubble of a run, like any messenger
      if (!mine) row.appendChild(last ? el("button", { type: "button", class: "av-btn", "aria-label": "Profile of " + m.name, onclick: open, disabled: who.gone ? "" : null }, avatar(who.gone ? { name: m.name } : who, "sm")) : el("span", { class: "av-gap", "aria-hidden": "true" }));
      if (first && !mine && !dm) {
        body.appendChild(el("header", null,
          el("button", { type: "button", class: "name", text: m.name, onclick: open, disabled: who.gone ? "" : null }),
          who.owner ? el("span", { class: "tag", text: "Owner" }) : null));
        if (who.seeking) body.appendChild(el("span", { class: "looks", text: "Looks for: " + who.seeking }));
      }
      if (m.photo) {
        var src = "/api/photo?id=" + m.photo, img = el("img", { src: src, alt: "Photo from " + m.name, loading: "lazy", width: m.pw || null, height: m.ph || null });
        if (stick) img.addEventListener("load", function () { box.scrollTop = box.scrollHeight; });
        body.appendChild(el("button", { type: "button", class: "photo", "aria-label": "Open photo from " + m.name, onclick: function (ev) { ev.stopPropagation(); openPhoto(src, "Photo from " + m.name); } }, img));
      }
      if (m.text || m.tag) { var bp = el("p", { class: "bubble" }, m.tag ? el("span", { class: "tg tg-in", text: "#" + m.tag }) : null); linked(bp, m.text || ""); body.appendChild(bp); }
      if (m.pend) { body.appendChild(pendLine(m)); row.classList.add("is-pend"); }
      else if (last) body.appendChild(el("time", { class: "msg-when", text: clock(m.ts) + (m.edited ? " · edited" : "") }));
      row.appendChild(body);
      if ((mine || S.me.admin) && !m.pend) {
        var x = el("button", { type: "button", class: "msg-x", text: "Remove" });
        x.addEventListener("click", function (ev) {
          ev.stopPropagation();
          if (x.getAttribute("data-sure") !== "1") { x.setAttribute("data-sure", "1"); x.textContent = "Press again to remove"; row.classList.add("sel"); return; }
          api("/api/message/delete", { id: m.id }).then(function () { poll(true); }, fail);
        });
        row.appendChild(x);
        row.addEventListener("click", function () {
          var was = row.classList.contains("sel"), all = box.querySelectorAll(".msg.sel");
          for (var i = 0; i < all.length; i++) all[i].classList.remove("sel");
          if (!was) row.classList.add("sel");
        });
      }
      box.appendChild(row);
      prev = m;
    });
    if (stick) box.scrollTop = box.scrollHeight;
  }
  function grow() {
    var t = $("compose-text");
    t.style.height = "auto";
    t.style.height = Math.min(160, t.scrollHeight) + "px";
  }
  var pickTag = "", showTag = "";
  function renderTagRows() {
    renderKinds();
    if (!S || !S.tags) return;
    var pick = $("tag-pick"), filt = $("tag-filter");
    pick.textContent = ""; filt.textContent = "";
    S.tags.forEach(function (t) {
      pick.appendChild(el("button", { type: "button", class: "tg" + (pickTag === t ? " on" : ""), "aria-pressed": pickTag === t ? "true" : "false", text: "#" + t, onclick: function () { pickTag = pickTag === t ? "" : t; renderTagRows(); } }));
    });
    ["All"].concat(S.tags).forEach(function (t) {
      var on = (t === "All" && !showTag) || showTag === t;
      filt.appendChild(el("button", { type: "button", class: "tg" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false", text: t === "All" ? "All" : "#" + t, onclick: function () { showTag = t === "All" ? "" : t; renderTagRows(); renderMsgs(false); } }));
    });
  }
  /* ---------- "I'm looking for…": fill in the blanks, then edit it in the chat box ---------- */
  function lfText() {
    var who = $("lf-who").value.trim(), knows = $("lf-knows").value.trim(), price = $("lf-price").value.trim();
    if (!who) return "";
    return "I'm looking for " + who + (knows ? " who understands " + knows : "") + (price ? (knows ? " and can do it for " : " who can do it for ") + price : "") + ".";
  }
  function lfPreview() { var t = lfText(); $("lf-prev").textContent = t || "I'm looking for … who understands … and can do it for …"; $("lf-prev").classList.toggle("muted", !t); }
  function lfToggle(on) {
    $("lf").hidden = !on; $("lf-open").setAttribute("aria-expanded", on ? "true" : "false");
    if (on) { if (!$("lf-who").value && S && S.me.seeking) $("lf-who").value = S.me.seeking.charAt(0).toLowerCase() + S.me.seeking.slice(1); lfPreview(); $("lf-who").focus(); }
  }
  $("lf-open").addEventListener("click", function () { lfToggle($("lf").hidden); });
  $("lf-x").addEventListener("click", function () { lfToggle(false); $("compose-text").focus(); });
  ["lf-who", "lf-knows", "lf-price"].forEach(function (id) {
    $(id).addEventListener("input", lfPreview);
    $(id).addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); $("lf-use").click(); } });
  });
  $("lf-use").addEventListener("click", function () {
    var t = lfText();
    if (!t) { setStatus("Fill in who you are looking for first."); $("lf-who").focus(); return; }
    var c = $("compose-text");
    c.value = c.value.trim() ? c.value.replace(/\s+$/, "") + "\n" + t : t;
    if (chat.room && chat.room.kind !== "dm") { pickTag = "Job"; renderTagRows(); }
    lfToggle(false); grow(); setStatus(""); c.focus(); c.setSelectionRange(c.value.length, c.value.length);
  });

  /* ---------- photos ---------- */
  var shot = null;
  /* Make the photo smaller in the browser: at most 1600 pixels wide or high, as JPEG. This also drops camera data such as location. */
  function shrink(file, maxSide) {
    return new Promise(function (ok, no) {
      if (!file || !/^image\//.test(file.type || "image/")) return no(new Error("That is not a photo."));
      if (file.size > 40 * 1024 * 1024) return no(new Error("That photo is too big. Pick a smaller one."));
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var max = maxSide || 1600, w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, max / Math.max(w, h));
        w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
        var c = document.createElement("canvas"); c.width = w; c.height = h;
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
        URL.revokeObjectURL(url);
        (function go(q) {
          c.toBlob(function (b) {
            if (!b) return no(new Error("This photo could not be read. Try another one."));
            if (b.size > 1400 * 1024 && q > 0.45) return go(q - 0.12);
            ok({ blob: b, w: w, h: h });
          }, "image/jpeg", q);
        })(0.82);
      };
      im.onerror = function () { URL.revokeObjectURL(url); no(new Error("This photo could not be read. Try a JPEG or PNG.")); };
      im.src = url;
    });
  }
  function clearShot() {
    if (shot && shot.url) URL.revokeObjectURL(shot.url);
    shot = null; $("shot").hidden = true; $("shot-img").removeAttribute("src"); $("compose-file").value = "";
  }
  function takeShot(file) {
    if (!chat.room) return;
    setStatus("");
    $("shot-note").textContent = "Making the photo ready…"; $("shot").hidden = false;
    shrink(file).then(function (r) {
      clearShot();
      shot = r; shot.url = URL.createObjectURL(r.blob);
      $("shot-img").src = shot.url; $("shot-note").textContent = "Photo ready. Add a line if you like, then press Send."; $("shot").hidden = false;
      $("compose-text").focus();
    }, function (e) { clearShot(); fail(e); });
  }
  function openPhoto(src, alt) {
    $("lightbox-img").src = src; $("lightbox-img").alt = alt; $("lightbox").hidden = false; $("lightbox-x").focus();
  }
  function closePhoto() { $("lightbox").hidden = true; $("lightbox-img").removeAttribute("src"); }
  $("lightbox").addEventListener("click", closePhoto);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !$("lightbox").hidden) closePhoto(); });
  $("compose-file").addEventListener("change", function () { if (this.files && this.files[0]) takeShot(this.files[0]); });
  $("shot-x").addEventListener("click", clearShot);
  $("compose-text").addEventListener("paste", function (ev) {
    var items = (ev.clipboardData && ev.clipboardData.files) || [];
    if (items.length && /^image\//.test(items[0].type)) { ev.preventDefault(); takeShot(items[0]); }
  });
  $("msgs").addEventListener("dragover", function (ev) { if (ev.dataTransfer && [].indexOf.call(ev.dataTransfer.types, "Files") > -1) ev.preventDefault(); });
  $("msgs").addEventListener("drop", function (ev) {
    var f = ev.dataTransfer && ev.dataTransfer.files;
    if (f && f.length) { ev.preventDefault(); takeShot(f[0]); }
  });
  function sendPhoto(text) {
    var fd = new FormData();
    fd.append("room", chat.room.id); fd.append("text", text); fd.append("tag", chat.room.kind !== "dm" ? pickTag : "");
    fd.append("w", shot.w); fd.append("h", shot.h); fd.append("file", shot.blob, "photo.jpg");
    return fetch("/api/photo", { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) {
      if (r.status === 401) { try { localStorage.removeItem("ro_cache1"); } catch (e) { /* ignore */ } location.href = "/login"; throw new Error("Signed out."); }
      return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.error) || "Something went wrong. Try again."); clearShot(); return j; });
    });
  }
  var pendN = 0;
  chat.pending = [];
  function sendQuick(text) {
    // Text goes out at once: you see it right away with "Sending", then it turns real.
    var room = chat.room, tag = room.kind !== "dm" ? pickTag : "";
    var p = { id: "p" + (++pendN), pend: "sending", member: S.me.id, name: S.me.name, username: S.me.username, text: text, tag: tag || null, ts: Date.now(), room: room.id };
    chat.pending.push(p);
    var t = $("compose-text"); t.value = ""; grow();
    pickTag = room.id === "roomone" ? "Need" : ""; renderTagRows();
    $("v-chat").classList.remove("posting"); t.blur();
    renderMsgs(false);
    $("msgs").scrollTop = room.id === "roomone" ? 0 : $("msgs").scrollHeight;
    function go2() {
      p.pend = "sending"; renderMsgs(false);
      api("/api/room", { id: room.id, text: text, tag: tag }).then(function (j) {
        p.real = j.id; p.pend = "sent";
        if (j && j.gm) { setStatus(j.onTime ? "GM at " + j.gm + ". On time. Ticked in My work." : "GM at " + j.gm + ". Later than your time.", "ok"); load().catch(function () {}); }
        if (chat.room === room) { chat.busy = false; poll(false); }
        taskDoneAt(room.id);
      }, function (e) { p.pend = "failed"; p.err = e && e.message; if (chat.room === room) renderMsgs(false); });
    }
    p.retry = go2;
    go2();
  }
  function withPending(list) {
    if (!chat.room || !chat.pending.length) return list;
    var have = {}; list.forEach(function (m) { have[m.id] = 1; });
    chat.pending = chat.pending.filter(function (p) { return !(p.real && have[p.real]); });
    var mine = chat.pending.filter(function (p) { return p.room === chat.room.id; });
    return mine.length ? list.concat(mine) : list;
  }
  function pendLine(m) {
    if (!m.pend) return null;
    if (m.pend === "failed") return el("button", { type: "button", class: "pend failed", onclick: function () { m.retry(); } }, "Not sent. " + (m.err && !/connection/i.test(m.err) ? m.err + " " : "") + "Tap to try again.");
    return el("span", { class: "pend" }, m.pend === "sent" ? "Sent" : "Sending…");
  }
  function send() {
    var t = $("compose-text"), text = t.value.trim();
    if ((!text && !shot) || !chat.room) return;
    if (!shot && !(taskCtx && taskCtx.draft && text === taskCtx.draft.trim())) { sendQuick(text); return; }
    if (taskCtx && taskCtx.draft && text === taskCtx.draft.trim() && !shot) { setStatus("Fill in the text first, then press Send."); t.focus(); return; }
    $("compose-go").disabled = true;
    (shot ? sendPhoto(text) : api("/api/room", { id: chat.room.id, text: text, tag: chat.room.kind !== "dm" ? pickTag : "" })).then(function (j) {
      if (j && j.gm) { setStatus(j.onTime ? "GM at " + j.gm + ". On time. Ticked in My work." : "GM at " + j.gm + ". Later than your time."); load().catch(function () {}); }
      t.value = ""; grow(); pickTag = chat.room && chat.room.id === "roomone" ? "Need" : ""; renderTagRows(); if (!(j && j.gm)) setStatus(""); $("msgs").scrollTop = chat.room && chat.room.id === "roomone" ? 0 : $("msgs").scrollHeight; poll(false);
      $("v-chat").classList.remove("posting"); t.blur();
      if (chat.room) taskDoneAt(chat.room.id);
    }, fail).then(function () { $("compose-go").disabled = false; });
  }
  $("compose").addEventListener("submit", function (ev) { ev.preventDefault(); send(); });
  $("compose-text").addEventListener("input", grow);
  $("compose-text").addEventListener("keydown", function (ev) {
    // A task text with several lines: Enter goes to the next line, the Send button sends.
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && !(taskCtx && taskCtx.multi && chat.room && chat.room.id === taskCtx.room)) { ev.preventDefault(); send(); }
  });

  /* ---------- members list (right) ---------- */
  function renderPeople() {
    var box = $("people-list"), room = chat.room;
    if (!room || !S) return;
    var all = S.people.concat([meAsPerson()]);
    all.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
    var groups;
    if (room.kind === "group") {
      var ids = chat.members || [];
      groups = [["Members", all.filter(function (p) { return ids.indexOf(p.id) > -1; })]];
    } else {
      var need = ROOMS[room.id] ? ROOMS[room.id].min : 0;
      groups = [["Owner", all.filter(function (p) { return p.owner; })]];
      for (var lv = LEVEL.length - 1; lv >= need; lv--) (function (n) {
        groups.push([LEVEL[n], all.filter(function (p) { return !p.owner && Math.min(LEVEL.length - 1, p.level) === n; })]);
      })(lv);
    }
    box.textContent = "";
    groups.forEach(function (g) {
      if (!g[1].length) return;
      box.appendChild(el("span", { class: "cat" }, g[0], el("span", { text: String(g[1].length) })));
      g[1].slice(0, 300).forEach(function (p) {
        box.appendChild(el("button", { type: "button", class: "who", onclick: function () { openPop(p); } },
          avatar(p, "sm"), el("span", { class: "who-t" }, el("span", { text: p.name + (p.self ? " (you)" : "") }), p.seeking ? el("small", { text: "Looks for: " + p.seeking }) : null)));
      });
    });
  }

  /* ---------- rail and message list ---------- */
  var peopleFilter = "";
  function renderRail() {
    var box = $("rail-groups");
    box.textContent = "";
    S.teams.filter(function (t) { return t.mine; }).forEach(function (t) {
      var words = t.name.trim().split(/\s+/), short = words.length > 1 ? words[0].charAt(0) + words[1].charAt(0) : t.name.slice(0, 2);
      box.appendChild(el("button", { type: "button", class: "pill", "data-group": String(t.id), title: t.name, "aria-label": "Team " + t.name, text: short },
        unread("team:" + t.id) ? el("i", { class: "dot" }) : null));
    });
  }
  function renderDmList() {
    var box = $("dm-list"), q = peopleFilter.toLowerCase().replace(/^@/, ""), L = S.latest || {};
    var list = S.people.filter(function (p) { return (p.level >= 1 || p.owner) && (!q || haystack(p).indexOf(q) > -1); });
    list.sort(function (a, b) {
      var x = L["dm:" + a.id] || 0, y = L["dm:" + b.id] || 0;
      return x !== y ? y - x : (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1);
    });
    box.textContent = "";
    var D = S.dmLast || {};
    list.slice(0, 200).forEach(function (p) {
      var k = "dm:" + p.id, last = D[k], un = unread(k);
      var line = last ? (last.me ? "You: " : "") + (last.t || (last.photo ? "Sent a photo" : "")) : (p.builds ? p.builds : p.username ? "@" + p.username : "Say hi");
      box.appendChild(el("button", { type: "button", class: "ch person inbox-row" + (un ? " unread" : ""), "data-person": String(p.id), title: p.username ? "@" + p.username : p.name },
        avatar(p, "md"),
        el("span", { class: "ib-txt" }, el("b", { text: p.name }), el("small", { text: line })),
        el("span", { class: "ib-side" }, last ? el("time", { text: ago(last.ts) }) : null, un ? el("i", { class: "ib-dot", "aria-label": "New" }) : null)));
    });
    $("dm-empty").hidden = list.length > 0;
    $("dm-empty").textContent = q ? "Nobody by that name." : "No other members yet.";
  }
  function renderUnread() {
    if (!S) return;
    var i, list = document.querySelectorAll("#pane-home .ch[data-room]"), any = false;
    for (i = 0; i < list.length; i++) list[i].classList.toggle("unread", unread(list[i].getAttribute("data-room")));
    var home = false, group = false, invited = S.teams.some(function (t) { return t.invited && !t.mine; });
    for (var k in S.latest) {
      if (!unread(k)) continue;
      if (k.indexOf("dm:") === 0) any = true; else if (k.indexOf("team:") === 0) group = true; else home = true;
    }
    $("dm-dot").hidden = !any;
    var dmN = 0; for (var d in S.latest) if (d.indexOf("dm:") === 0 && unread(d)) dmN++;
    $("bar-dm-n").hidden = !dmN; $("bar-dm-n").textContent = String(dmN);
    $("tab-dm-n").hidden = !dmN; $("tab-dm-n").textContent = String(dmN);
    $("x-dm-n").hidden = !dmN; $("x-dm-n").textContent = String(dmN); $("x-home-dot").hidden = !home;
    $("tab-chat-dot").hidden = !(home || group);
    $("bar-dm").setAttribute("aria-label", dmN ? "Messages, " + dmN + " new" : "Messages");
    $("home-dot").hidden = !home || space === "home";
    var tm = document.querySelector('#pane-home .ch[data-view="teams"]');
    if (tm) tm.classList.toggle("unread", invited && rank() >= 1);
    $("nav-dot").hidden = !(any || home || group || invited);
    renderRail(); renderDmList(); markNav();
  }
  function filterPeople(v) {
    peopleFilter = v.trim();
    if ($("dm-search").value !== v) $("dm-search").value = v;
    if ($("people-search").value !== v) $("people-search").value = v;
    renderDmList(); renderDirect();
  }
  $("dm-search").addEventListener("input", function () { filterPeople($("dm-search").value); });
  $("side-x").addEventListener("click", closeNav);
  function closeActs() { $("acts").hidden = true; $("plus").setAttribute("aria-expanded", "false"); $("plus").classList.remove("on"); }
  $("fab").addEventListener("click", function () {
    $("v-chat").classList.add("posting"); if (!pickTag) { pickTag = "Need"; renderKinds(); } $("compose-text").focus();
  });
  function renderKinds() {
    var b = document.querySelectorAll("#kinds button");
    for (var i = 0; i < b.length; i++) b[i].setAttribute("aria-pressed", b[i].getAttribute("data-k") === pickTag ? "true" : "false");
    $("compose-text").placeholder = pickTag === "Offer" ? "What can you do, and for how much?" : pickTag === "Done" ? "What did you get done?" : pickTag === "Bounty" ? "The mission and the reward. Like: €100 for an intro to a clothing brand" : "What needs to get done? By when, and for how much?";
  }
  $("kinds").addEventListener("mousedown", function (e) { e.preventDefault(); }); // keep the keyboard up while you pick
  $("kinds").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; pickTag = b.getAttribute("data-k"); renderKinds(); });
  $("how-x").addEventListener("click", function () { $("how").hidden = true; try { localStorage.setItem("ro_how", "1"); } catch (e) { /* ignore */ } });
  $("msgs").addEventListener("click", function () {
    if ($("v-chat").classList.contains("posting") && !$("compose-text").value.trim() && !shot) $("v-chat").classList.remove("posting");
  });
  $("plus").addEventListener("click", function () {
    var on = $("acts").hidden; $("acts").hidden = !on; $("plus").setAttribute("aria-expanded", on ? "true" : "false"); $("plus").classList.toggle("on", on);
  });
  $("acts").addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return;
    var a = b.getAttribute("data-act"), t = $("compose-text");
    closeActs();
    if (a === "team") { go("teams"); setTimeout(function () { var n = $("team-name"); if (n) { n.scrollIntoView({ block: "center" }); if (!narrow()) n.focus(); } }, 120); return; }
    if (a === "work") { lfToggle(true); return; }
    pickTag = a === "ask" ? "Question" : "Win"; renderTagRows();
    t.value = a === "win" ? "Win: " : ""; grow(); t.focus();
  });
  $("xnav").addEventListener("click", function (e) {
    var b = e.target.closest(".xi"); if (!b) return;
    var x = b.getAttribute("data-x");
    if (x === "dm") {
      setSpace("dm");
      var first = document.querySelector("#dm-list .ch.unread") || document.querySelector("#dm-list .ch");
      if (first) first.click(); else if (!narrow()) $("dm-search").focus();
      return;
    }
    if (x === "tour") { openTour(0); return; }
    setSpace("home");
    if (x === "home") openHomeRoom("roomone"); else go(x);
  });
  $("x-post").addEventListener("click", function () { setSpace("home"); openHomeRoom("roomone"); $("v-chat").classList.add("posting"); if (!$("compose").hidden) $("compose-text").focus(); });
  $("x-me").addEventListener("click", function () { setSpace("home"); go("account"); });
  $("hometabs").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) openHomeRoom(b.getAttribute("data-home")); });
  $("x-search").addEventListener("input", renderFound);
  $("tag-open").addEventListener("click", function () { var on = $("tagbar").hidden; $("tagbar").hidden = !on; $("tag-open").setAttribute("aria-expanded", on ? "true" : "false"); });
  $("tabs").addEventListener("click", function (e) {
    var b = e.target.closest(".mtab"); if (!b) return;
    var t = b.getAttribute("data-tab");
    closeNav();
    if (t === "training") go("training");
    else if (t === "chat") openHomeRoom("roomone");
    else if (t === "dm") {
      setSpace("dm"); openNav();
      var first = document.querySelector("#dm-list .ch.unread");
      if (first) first.click(); else if (!narrow()) $("dm-search").focus();
    }
    else if (t === "profile") go("profile");
    else if (t === "affiliate") go("affiliate");
    else if (t === "direct") go("direct");
    window.scrollTo(0, 0);
  });
  $("bar-dm").addEventListener("click", function () {
    setSpace("dm");
    if (window.matchMedia("(max-width: 760px)").matches) openNav();
    var first = document.querySelector("#dm-list .ch.unread");
    if (first) first.click(); else if (!narrow()) $("dm-search").focus();
  });
  $("people-search").addEventListener("input", function () { filterPeople($("people-search").value); });

  /* ---------- groups ---------- */
  var groupFilter = "", inviteFor = null;
  function groupLine(t) {
    return (t.about ? t.about.replace(/[.\s]+$/, "") + ". " : "") + (t.open ? "Open team, " : "Invite only, ") + t.n + (t.n === 1 ? " member" : " members");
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
      groupSection("Your teams", mine, function (t, rows) {
        rows.appendChild(el("div", { class: "row" }, el("div", null, el("b", { text: t.name }), el("span", { text: groupLine(t) })),
          el("div", { class: "acts" },
            el("button", { class: "btn", type: "button", text: "Open room", onclick: function () { openGroup(t); } }),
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
      groupSection("Open teams", open, function (t, rows) {
        rows.appendChild(el("div", { class: "row" }, el("div", null, el("b", { text: t.name }), el("span", { text: groupLine(t) })),
          el("div", { class: "acts" }, el("button", { class: "btn", type: "button", text: "Join", onclick: function () {
            api("/api/team/join", { id: t.id }).then(load, fail).then(function () { var g = team(t.id); if (g && g.mine) openGroup(g); });
          } }))));
      })
    ];
    var any = false;
    sections.forEach(function (sec) { if (sec) { box.appendChild(sec); any = true; } });
    $("team-empty").hidden = any;
    $("team-empty").textContent = q ? "No team by that name." : "No teams yet. Start the first one.";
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
  /* the group's own side pane */
  function spaceTeam() { return space.indexOf("g:") === 0 ? team(Number(space.slice(2))) : null; }
  function resetLeave() { var b = $("group-leave"); b.removeAttribute("data-sure"); b.textContent = "Leave team"; }
  $("group-invite").addEventListener("click", function () {
    var f = $("side-invite");
    f.hidden = !f.hidden;
    if (!f.hidden) $("side-invite-name").focus();
  });
  $("side-invite").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var t = spaceTeam(), name = $("side-invite-name").value.trim();
    if (!t || !name) return;
    api("/api/team/invite", { id: t.id, username: name }).then(function () {
      $("side-invite-name").value = ""; $("side-invite").hidden = true; closeNav();
      setStatus("Invite sent to @" + name.replace(/^@/, "") + ".");
    }, function (e) { closeNav(); fail(e); });
  });
  $("group-leave").addEventListener("click", function () {
    var t = spaceTeam(), b = $("group-leave");
    if (!t) return;
    if (b.getAttribute("data-sure") !== "1") { b.setAttribute("data-sure", "1"); b.textContent = "Press again to leave"; return; }
    api("/api/team/leave", { id: t.id }).then(function () { resetLeave(); closeNav(); go("teams"); return load(); }, fail);
  });

  /* ---------- people ---------- */
  /* ---------- training ---------- */
  var lesson = null, editing = null;
  /* ---------- tasks: what to do, why, and a button to the right place ---------- */
  var GO_LABEL = { chat: "Open the chat", photo: "Post a photo in the chat", todo: "Open my to-do list", day: "Fill in my day", profile: "Open my profile", people: "Show people who can help me", help: "Open the chat", none: "" };
  var GO_HOW = {
    chat: "The button opens the chat with the text ready. Fill it in and press Send. Then this task is done.",
    photo: "The button opens the chat and lets you pick a photo. Press Send. Then this task is done.",
    todo: "The button takes you to your to-do list. Add your tasks there. Then this task is done.",
    day: "The button takes you to the questions about your day. Save them. Then this task is done.",
    profile: "The button opens your profile. Fill it in and save. Then this task is done.",
    people: "The button shows the people who can help you. Open a card, turn it over, press Accept card. After three cards this task is done.",
    help: "The button opens the chat. Find a #Question or #Job, answer it and press Send. Then this task is done.",
    none: "Do it, then press the button below."
  };
  var taskCtx = null;
  function nextLesson() { return S.lessons.filter(function (l) { return !l.done; })[0] || null; }
  function lessonNo(l) { return S.lessons.indexOf(l) + 1; }
  function minsText(m) { return m ? "About " + m + (m === 1 ? " minute" : " minutes") : ""; }
  /* ---------- the doors: one minute of buttons, then pick the first door you open ---------- */
  /* Each answer: the word, one short line, and how much it points to each door. */
  var QUIZ = [
    { q: "Which system do you want to build?", note: "Pick the one that speaks to you most. One is best.", tiles: true, a: [
      ["Dropshipping", { dropship: 8 }, "Sell products without stock"], ["Branded store", { brand: 8 }, "Your own brand, products from a supplier"],
      ["Webshops", { developer: 8 }, "Build shops and sites for others"], ["Closing", { closing: 8 }, "Close sales calls"],
      ["Cold calling", { coldcall: 8 }, "Call and book meetings"], ["Affiliate", { affiliate: 8 }, "Earn per sale with your link"],
      ["Content", { content: 8 }, "Make videos and posts"], ["Freelance", { freelance: 8 }, "Sell one skill"],
      ["Crypto", { crypto: 8 }, "Work for crypto projects"]] },
  ];
  var quiz = null;
  function doorName(k) { var d = (S.doors || []).filter(function (x) { return x.key === k; })[0]; return d ? d.name : ""; }
  function startQuiz() { quiz = { i: 0, score: {}, picked: [] }; renderTraining(); }
  function renderQuiz() {
    var box = $("door-quiz");
    box.textContent = "";
    if (quiz.i < QUIZ.length) {
      var Q = QUIZ[quiz.i];
      box.appendChild(el("span", { class: "label", text: "Step 1 of 3: pick your system" }));
      box.appendChild(el("h1", { class: "quiz-q", text: Q.q }));
      if (Q.note) box.appendChild(el("p", { class: "note", text: Q.note }));
      var answers = el("div", { class: "quiz-a tiles" + (Q.tiles ? " big" : "") });
      Q.a.forEach(function (x) {
        answers.appendChild(el("button", { type: "button", class: "quiz-btn tile-q" }, el("b", { text: x[0] }), x[2] ? el("span", { text: x[2] }) : null));
        answers.lastChild.addEventListener("click", function () {
          if (Q.tiles) { chooseDoor(Object.keys(x[1])[0]); return; } // one click: this is your system
          for (var k in x[1]) quiz.score[k] = (quiz.score[k] || 0) + x[1][k];
          quiz.picked.push(x[0]); quiz.i++; renderQuiz(); window.scrollTo(0, 0);
        });
      });
      box.appendChild(answers);

      if (S.me.door) box.appendChild(el("button", { type: "button", class: "back", text: "Keep my door: " + doorName(S.me.door), onclick: function () { quiz = null; renderTraining(); } }));
      var b0 = box.querySelector(".quiz-btn"); if (b0) b0.focus({ preventScroll: true });
      return;
    }
    /* the result: our pick on top, then every door */
    var order = (S.doors || []).filter(function (d) { return d.key !== "other"; }).slice().sort(function (a, b) { return (quiz.score[b.key] || 0) - (quiz.score[a.key] || 0); });
    var pick = order[0];
    box.appendChild(el("span", { class: "label", text: "Step 2 of 2: open your door" }));
    box.appendChild(el("h1", { class: "quiz-q", text: "We think: " + pick.name }));
    box.appendChild(el("p", { class: "lead", text: pick.line + " Based on your answers. You choose: pick the door you open first." }));
    var grid = el("div", { class: "doors" });
    order.concat((S.doors || []).filter(function (d) { return d.key === "other"; })).forEach(function (d, n) {
      grid.appendChild(el("button", { type: "button", class: "door" + (n === 0 ? " pick" : ""), onclick: function () { chooseDoor(d.key); } },
        n === 0 ? el("span", { class: "door-tag", text: "Our pick" }) : (n < 3 ? el("span", { class: "door-tag soft", text: "Also a fit" }) : null),
        el("b", { text: d.name }), el("span", { text: d.line }), el("span", { class: "door-go", text: "Open this door" })));
    });
    box.appendChild(grid);
    box.appendChild(el("p", { class: "note", text: "Fast is possible, but nobody can promise money. You can change your door later." }));
    box.appendChild(el("button", { type: "button", class: "back", text: "Do the questions again", onclick: startQuiz }));
  }
  function chooseDoor(key) {
    api("/api/door", { door: key }).then(function () {
      quiz = null;
      return load().then(function () {
        go("training");
        setStatus("");
      });
    }, fail);
  }
  /* ---------- step 2: your plan, step 3: your day ---------- */
  var PLAN = {
    dropship: [["name", "Store name", "Example: PawPure"], ["product", "Your product", "Example: a pet hair remover"], ["who", "Who it is for", "Example: dog owners with a couch"], ["price", "Your price", "Example: €24.95"], ["supplier", "Your supplier", "Example: CJdropshipping"]],
    brand: [["name", "Brand name", "Example: Ardore"], ["niche", "Niche", "Example: streetwear for young creatives"], ["product", "First product", "Example: one long-sleeve"], ["who", "Who it is for", "Example: 18 to 25, city"], ["price", "Your price", "Example: €49"]],
    developer: [["what", "What you build", "Example: one-page sites and webshops"], ["who", "For which businesses", "Example: salons and garages"], ["price", "Your price", "Example: €500 a site"], ["demo", "Your demo link", "https://"]],
    closing: [["offer", "Offer you close for", "Example: a fitness coach program"], ["commission", "Your commission", "Example: 10% per sale"], ["calls", "Calls per day", "Example: 5"]],
    coldcall: [["niche", "Who you call", "Example: garages in Zeeland"], ["client", "Who pays you", "Example: a website agency"], ["price", "Price per appointment", "Example: €50"], ["calls", "Calls per day", "Example: 30"]],
    affiliate: [["product", "Product", "Example: a skincare set"], ["program", "Program", "Example: the brand's own program"], ["earn", "You earn per sale", "Example: €8"], ["where", "Where you post", "Example: TikTok and my bio"]],
    content: [["niche", "Niche", "Example: home workouts"], ["platform", "Platform", "Example: TikTok"], ["posts", "Posts per day", "Example: 2"], ["brands", "Brands you want to work with", "Example: small sports brands"]],
    freelance: [["skill", "Your skill", "Example: video editing"], ["who", "For who", "Example: coaches on Instagram"], ["price", "Your price", "Example: €40 a video"], ["where", "Where you find clients", "Example: Instagram DMs"]],
    crypto: [["role", "Your role", "Example: community moderator"], ["projects", "Projects you like", "Example: two new games"], ["where", "Where you apply", "Example: the projects' own sites"]],
    other: [["what", "What you build", "Example: a cleaning service"], ["who", "For who", "Example: offices in my town"]]
  };
  var DAILY = {
    dropship: [["Post one video of the product", "10:00"], ["Answer every message", "13:00"], ["Check orders and ads", "17:00"]],
    brand: [["Post one video for the brand", "10:00"], ["Work 2 hours on the store", "14:00"], ["Answer every message", "18:00"]],
    developer: [["Build for 2 hours", "09:00"], ["Send your demo to 5 businesses", "13:00"], ["Follow up on answers", "17:00"]],
    closing: [["Practice the call once", "09:00"], ["Do your calls", "11:00"], ["Write down what you learned", "18:00"]],
    coldcall: [["Make your list for today", "08:30"], ["Make 30 calls", "10:00"], ["Write down your numbers", "17:00"]],
    affiliate: [["Post one piece of content", "10:00"], ["Share your link with 5 people who need it", "14:00"], ["Check clicks and sales", "20:00"]],
    content: [["Post one video", "10:00"], ["Film tomorrow's video", "15:00"], ["Send your work to 3 brands", "17:00"]],
    freelance: [["Do client work for 2 hours", "09:00"], ["Message 5 possible clients", "13:00"], ["Post one example", "17:00"]],
    crypto: [["Learn one thing about safety", "09:00"], ["Apply or do the work", "13:00"], ["Post one example", "17:00"]],
    other: [["Work 2 hours on your plan", "09:00"], ["Talk to 3 possible customers", "14:00"]]
  };
  var routineDraft = null, editingPlan = false, editingRoutine = false;
  function renderPlanForm(box) {
    var door = S.me.door, fields = PLAN[door] || PLAN.other, cur = S.me.plan || {}, inputs = {};
    box.appendChild(el("span", { class: "label", text: "Step 2 of 3: your plan" }));
    box.appendChild(el("h1", { class: "quiz-q", text: doorName(door) + ": your plan" }));
    box.appendChild(el("p", { class: "lead", text: "Write down what you build. Short answers are fine. You can change it later." }));
    var form = el("form", { class: "card setup-form" });
    function field(key, label, ph, wide) {
      var inp = el(wide ? "textarea" : "input", { maxlength: "200", placeholder: ph, value: wide ? null : (cur[key] || "") });
      if (wide) inp.value = cur[key] || "";
      inputs[key] = inp;
      return el("label", { class: "field" + (wide ? " wide" : "") }, el("span", { class: "label", text: label }), inp);
    }
    form.appendChild(field("line", "Your plan in one line", "Example: I sell one pet product to dog owners through TikTok.", true));
    var grid = el("div", { class: "grid2" });
    fields.forEach(function (f) { grid.appendChild(field(f[0], f[1], f[2])); });
    grid.appendChild(field("goal", "Your goal for day 30", "Example: 10 orders"));
    form.appendChild(grid);
    form.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit", text: S.me.setup ? "Save my plan" : "Next: my day" }),
      editingPlan ? el("button", { type: "button", class: "btn ghost", text: "Cancel", onclick: function () { editingPlan = false; renderTraining(); } }) : null));
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var plan = {}; for (var k in inputs) plan[k] = inputs[k].value;
      api("/api/plan/about", { plan: plan }).then(function () { editingPlan = false; window.scrollTo(0, 0); return load(); }, fail);
    });
    box.appendChild(form);
    inputs.line.focus();
  }
  function renderRoutineForm(box) {
    var door = S.me.door;
    if (!routineDraft) routineDraft = { wake: S.me.wake || "07:00", rows: editingRoutine ? [] : (DAILY[door] || DAILY.other).map(function (x) { return { text: x[0], at: x[1] }; }) };
    box.appendChild(el("span", { class: "label", text: editingRoutine ? "Your day" : "Step 3 of 3: your day" }));
    box.appendChild(el("h1", { class: "quiz-q", text: editingRoutine ? "Add to your day" : "Your day, every day" }));
    box.appendChild(el("p", { class: "lead", text: "These tasks come back every day, at your times. Keep it to what you really do. Ten at most." }));
    var form = el("form", { class: "card setup-form" }), list = el("div", { class: "routine" });
    function draw() {
      list.textContent = "";
      if (!editingRoutine || !S.track.tasks.some(function (t) { return t.kind === "gm"; })) {
        var wk = el("input", { type: "time", value: routineDraft.wake, "aria-label": "GM time" });
        wk.addEventListener("input", function () { routineDraft.wake = wk.value; });
        list.appendChild(el("div", { class: "rrow gm" }, wk, el("span", { class: "rtext", text: "Say GM in #room-one" }), el("small", { class: "note", text: "Everyone sees it. On time counts." })));
      }
      routineDraft.rows.forEach(function (r, n) {
        var t = el("input", { type: "time", value: r.at, "aria-label": "Time" }), x = el("input", { maxlength: "140", value: r.text, placeholder: "What you do", "aria-label": "Task" });
        t.addEventListener("input", function () { r.at = t.value; }); x.addEventListener("input", function () { r.text = x.value; });
        list.appendChild(el("div", { class: "rrow" }, t, x, el("button", { type: "button", class: "x", "aria-label": "Remove", text: "Remove", onclick: function () { routineDraft.rows.splice(n, 1); draw(); } })));
      });
      if (routineDraft.rows.length < 10) list.appendChild(el("button", { type: "button", class: "btn ghost small", text: "+ Add a daily task", onclick: function () { routineDraft.rows.push({ text: "", at: "" }); draw(); var all = list.querySelectorAll(".rrow input:not([type=time])"); if (all.length) all[all.length - 1].focus(); } }));
    }
    draw();
    form.appendChild(list);
    form.appendChild(el("div", { class: "acts" }, el("button", { class: "btn", type: "submit", text: editingRoutine ? "Add to my day" : "Start my work" }),
      editingRoutine ? el("button", { type: "button", class: "btn ghost", text: "Cancel", onclick: function () { editingRoutine = false; routineDraft = null; renderTraining(); } }) : null));
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      api("/api/plan/routine", { wake: routineDraft.wake, tasks: routineDraft.rows }).then(function () { routineDraft = null; editingRoutine = false; window.scrollTo(0, 0); return load(); }, fail);
    });
    box.appendChild(form);
  }
  function renderTraining() {
    var setupBox = $("setup-box"), needPlan = !quiz && S.me.door && (!S.me.plan || editingPlan), needDay = !quiz && S.me.door && !needPlan && (!S.me.setup || editingRoutine);
    // The page refreshes every 20 seconds. A form you are typing in is left alone, so nothing you write is lost.
    var step = needPlan ? "plan:" + S.me.door + (editingPlan ? ":edit" : "") : (needDay ? "day" + (editingRoutine ? ":edit" : "") : "");
    if (step && setupBox.getAttribute("data-step") === step && !setupBox.hidden) return;
    setupBox.setAttribute("data-step", step);
    setupBox.hidden = !(needPlan || needDay); setupBox.textContent = "";
    if (needPlan || needDay) {
      $("door-quiz").hidden = true; $("task-page").hidden = true; $("lesson-empty").hidden = true;
      if (needPlan) renderPlanForm(setupBox); else renderRoutineForm(setupBox);
      return;
    }
    var asking = !!quiz || !S.me.door;
    $("door-quiz").hidden = !asking; $("task-page").hidden = asking;
    if (asking) { $("lesson-empty").hidden = true; if (!quiz) quiz = { i: 0, score: {}, picked: [] }; renderQuiz(); return; }
    renderPlan();
    var dn = $("door-now"); dn.textContent = "";
    if (S.me.door) dn.appendChild(el("span", null, "Your door: ", el("b", { text: doorName(S.me.door) }), ". "));
    dn.appendChild(el("button", { type: "button", class: "linkbtn", text: S.me.door ? "Change door" : "Pick a door", onclick: startQuiz }));
    var box = $("lesson-list"), next = nextLesson(), done = S.lessons.filter(function (l) { return l.done; }).length;
    box.textContent = "";
    var nt = $("next-task");
    nt.textContent = "";
    nt.hidden = !S.lessons.length;
    if (next) {
      nt.appendChild(el("span", { class: "label", text: "Next up, task " + lessonNo(next) + " of " + S.lessons.length }));
      nt.appendChild(el("b", { class: "nt-title", text: next.title }));
      nt.appendChild(el("span", { class: "note", text: [minsText(next.mins), done + " of " + S.lessons.length + " done"].filter(Boolean).join(". ") + "." }));
      nt.appendChild(el("div", { class: "acts" }, el("button", { type: "button", class: "btn", text: "Start this task", onclick: function () { openLesson(next.id); } })));
    } else if (S.lessons.length) {
      nt.appendChild(el("b", { class: "nt-title", text: "All tasks done." }));
      nt.appendChild(el("span", { class: "note", text: "Keep saying GM, showing your work and filling in your day." }));
    }
    var rows = el("ol", { class: "task-list" });
    S.lessons.forEach(function (l, n) {
      rows.appendChild(el("li", { class: (l.done ? "done" : "") + (next && l.id === next.id ? " next" : "") },
        el("button", { type: "button", onclick: function () { openLesson(l.id); } },
          el("span", { class: "num", "aria-hidden": "true", text: l.done ? "✓" : String(n + 1) }),
          el("span", { class: "tl-t" }, el("b", { text: l.title }), el("small", { text: [l.done ? "Done" : (next && l.id === next.id ? "Next up" : "Open"), minsText(l.mins).toLowerCase()].filter(Boolean).join(", ") })))));
    });
    if (S.lessons.length) box.appendChild(rows);
    $("lesson-empty").hidden = true;
    $("lesson-empty").textContent = "No tasks yet. The first one is on its way.";
  }
  function showLesson() {
    var l = lesson, inList = S.lessons.filter(function (x) { return x.id === l.id; })[0];
    $("lesson-view-topic").textContent = ["Task " + (inList ? lessonNo(inList) : "") + " of " + S.lessons.length, minsText(l.mins)].filter(Boolean).join(". ");
    $("lesson-view-title").textContent = l.title;
    $("lesson-view-why").textContent = l.why ? "Why: " + l.why : "";
    $("lesson-view-why").hidden = !l.why;
    var ol = $("lesson-view-steps"); ol.textContent = "";
    String(l.body || "").split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (x, n) {
      ol.appendChild(el("li", null, el("span", { class: "num", "aria-hidden": "true", text: String(n + 1) }), el("div", null, el("b", { text: x }))));
    });
    var ok = typeof l.link === "string" && l.link.indexOf("https://") === 0;
    $("lesson-view-linkrow").hidden = !ok;
    if (ok) $("lesson-view-link").setAttribute("href", l.link);
    var g = l.go || "none";
    $("lesson-go-btn").textContent = GO_LABEL[g] || "";
    $("lesson-go-btn").hidden = !GO_LABEL[g];
    $("lesson-how").textContent = GO_HOW[g] || GO_HOW.none;
    $("lesson-done").textContent = g === "none" ? "I did it" : "I did it already";
    $("lesson-done").className = g === "none" ? "btn" : "btn ghost";
    $("lesson-do").hidden = !!l.done;
    $("lesson-next").hidden = !l.done;
    var nx = nextLesson();
    $("lesson-next-text").textContent = "Done. " + (nx ? "Next: " + nx.title + "." : "That was the last task.");
    $("lesson-next-go").hidden = !nx;
    $("lesson-next-go").onclick = nx ? function () { openLesson(nx.id); } : null;
  }
  function finishTask(id, title) {
    return api("/api/lesson/done", { id: id, done: true }).then(function () {
      return load().then(function () {
        var nx = nextLesson();
        setStatus("Task done: " + title + "." + (nx ? " Next: " + nx.title + "." : ""));
      });
    });
  }
  function setTaskBar() {
    var on = !!(taskCtx && chat.room && chat.room.id === taskCtx.room);
    $("taskbar").hidden = !on;
    if (on) $("taskbar-text").textContent = "Task: " + taskCtx.title + ". " + (taskCtx.help ? "Find a #Question or #Job above, answer it and press Send." : "Fill in the text, then press the Send button.") + " Then the task is done.";
  }
  $("taskbar-x").addEventListener("click", function () { taskCtx = null; setTaskBar(); });
  function doTask(l) {
    var g = l.go || "none", room = "roomone";
    if (g === "chat" || g === "photo" || g === "help") {
      openHomeRoom(room);
      // A ready text that starts with a label, like "#Job", sets that label on the message.
      var draft = l.draft || "", lab = /^#(\w+)\n/.exec(draft);
      if (lab && S.tags.indexOf(lab[1]) > -1 && chat.room.kind !== "dm") { pickTag = lab[1]; renderTagRows(); draft = draft.slice(lab[0].length); }
      taskCtx = { id: l.id, title: l.title, room: room, draft: draft, multi: /\n/.test(draft), help: g === "help" };
      if (draft) { $("compose-text").value = draft; grow(); }
      setTaskBar();
      if (g === "photo") $("compose-file").click();
      else { var t = $("compose-text"); t.focus(); var at = t.value.indexOf(": "); try { t.setSelectionRange(at > -1 ? at + 2 : t.value.length, at > -1 ? at + 2 : t.value.length); } catch (e) { /* ignore */ } }
    } else if (g === "todo") {
      taskCtx = { id: l.id, title: l.title, room: "todo" };
      go("program");
      setTimeout(function () { var f = document.querySelector("#task-card [data-task-form] input"); f.scrollIntoView({ block: "center", behavior: "smooth" }); f.focus({ preventScroll: true }); }, 60);
      setStatus("Task: " + l.title + ". Add your tasks here. Then the task is done.");
    } else if (g === "day") {
      taskCtx = { id: l.id, title: l.title, room: "day" };
      go("program");
      setTimeout(function () { var f = $("day-did"); f.scrollIntoView({ block: "center", behavior: "smooth" }); f.focus({ preventScroll: true }); }, 60);
    } else if (g === "people") {
      taskCtx = { id: l.id, title: l.title, room: "people", need: 3, got: 0 };
      go("program");
      setTimeout(function () { $("match-card").scrollIntoView({ block: "center", behavior: "smooth" }); }, 60);
      setStatus("Task: " + l.title + ". Open a card, turn it over and press Accept card. Three cards and the task is done.");
    } else if (g === "profile") {
      taskCtx = { id: l.id, title: l.title, room: "profile" };
      go("account");
    }
  }
  /** Called after something is saved. When it was the place of the open task, the task is done. */
  function taskDoneAt(where) {
    if (!taskCtx || taskCtx.room !== where) return;
    if (taskCtx.need && ++taskCtx.got < taskCtx.need) { setStatus("Card accepted. " + (taskCtx.need - taskCtx.got) + " more for your task."); return; }
    var t = taskCtx; taskCtx = null; setTaskBar();
    finishTask(t.id, t.title).catch(fail);
  }
  $("lesson-go-btn").addEventListener("click", function () { if (lesson) doTask(lesson); });
  function openLesson(id) {
    api("/api/lesson?id=" + id).then(function (j) { lesson = j; showLesson(); go("lesson"); renderAll(); }, fail);
  }
  $("lesson-back").addEventListener("click", function () { go("training"); });
  $("lesson-done").addEventListener("click", function () {
    if (!lesson) return;
    api("/api/lesson/done", { id: lesson.id, done: true }).then(function () { lesson.done = true; return load(); }).then(showLesson, fail);
  });
  $("lesson-undo").addEventListener("click", function () {
    if (!lesson) return;
    api("/api/lesson/done", { id: lesson.id, done: false }).then(function () { lesson.done = false; return load(); }).then(showLesson, fail);
  });
  function resetLessonForm() {
    editing = null;
    $("lesson-form-title").textContent = "New task";
    $("lesson-save").textContent = "Publish";
    $("lesson-cancel").hidden = true;
    $("lesson-title").value = ""; $("lesson-body").value = ""; $("lesson-link").value = ""; $("lesson-why").value = ""; $("lesson-draft").value = ""; $("lesson-mins").value = ""; $("lesson-go").value = "chat";
  }
  function renderTasksAdmin() {
    var box = $("admin-lessons");
    if (!box || !S.me.admin) return;
    box.textContent = "";
    var by = {};
    (S.allLessons || []).forEach(function (l) { (by[l.topic] = by[l.topic] || []).push(l); });
    S.topics.forEach(function (t) {
      if (!by[t]) return;
      var rows = el("div", { class: "rows" });
      by[t].forEach(function (l) {
        rows.appendChild(el("div", { class: "row" }, el("div", null, el("b", { text: l.title }), el("span", { text: l.mins ? l.mins + " min" : "" })),
          el("div", { class: "acts" }, el("button", { type: "button", class: "btn ghost small", text: "Edit", onclick: function () { api("/api/lesson?id=" + l.id).then(function (j) { lesson = j; editLesson(); }, fail); } }))));
      });
      box.appendChild(el("div", { class: "topic" }, el("div", { class: "topic-head" }, el("span", { class: "label", text: (S.topicNames && S.topicNames[t]) || t }), el("span", { class: "label", text: by[t].length + " tasks" })), rows));
    });
  }
  function editLesson() {
    if (!lesson) return;
    editing = lesson.id;
    $("lesson-form-title").textContent = "Edit task";
    $("lesson-save").textContent = "Save";
    $("lesson-cancel").hidden = false;
    $("lesson-topic").value = lesson.topic; $("lesson-title").value = lesson.title; $("lesson-body").value = lesson.body; $("lesson-link").value = lesson.link || "";
    $("lesson-why").value = lesson.why || ""; $("lesson-draft").value = lesson.draft || ""; $("lesson-mins").value = lesson.mins || ""; $("lesson-go").value = lesson.go || "none";
    if (view !== "tasksadmin") go("tasksadmin");
    $("lesson-form").scrollIntoView({ block: "start", behavior: "smooth" });
    $("lesson-title").focus({ preventScroll: true });
  }
  $("lesson-edit").addEventListener("click", editLesson);
  $("lesson-cancel").addEventListener("click", resetLessonForm);
  $("lesson-delete").addEventListener("click", function () {
    if (!lesson) return;
    var b = $("lesson-delete");
    if (b.getAttribute("data-sure") !== "1") { b.setAttribute("data-sure", "1"); b.textContent = "Press again to delete"; return; }
    api("/api/admin/lesson/delete", { id: lesson.id }).then(function () { b.removeAttribute("data-sure"); b.textContent = "Delete"; lesson = null; go("training"); return load(); }, fail);
  });
  $("lesson-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var body = { topic: $("lesson-topic").value, title: $("lesson-title").value.trim(), body: $("lesson-body").value.trim(), link: $("lesson-link").value.trim(),
      why: $("lesson-why").value.trim(), go: $("lesson-go").value, draft: $("lesson-draft").value, mins: $("lesson-mins").value };
    if (editing !== null) body.id = editing;
    $("lesson-save").disabled = true;
    api("/api/admin/lesson", body).then(function () { resetLessonForm(); setStatus(""); return load(); }, fail).then(function () { $("lesson-save").disabled = false; });
  });

  /* ---------- affiliate ---------- */
  function copyText(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1400); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { setStatus("Select the text and copy it yourself."); });
    else setStatus("Select the text and copy it yourself.");
  }
  function loadAffiliate() {
    api("/api/affiliate").then(function (a) {
      var has = !!a.username;
      $("af-pct").textContent = a.percent + "%";
      $("af-url").value = has ? a.link : "";
      $("af-copy").disabled = !has;
      $("af-nouser").hidden = has;
      $("af-bio").value = "Building online, every day. Join me in Room One (affiliate link): " + (has ? a.link : "");
      $("af-post").value = "I joined Room One: thirty days of real work, every day, and then a network of people who get things done.\n\nIf you are serious about building online, this is the place.\n\nJoin through my link (affiliate link): " + (has ? a.link : "");
      var per = Math.floor(a.price * a.percent / 100);
      stats("af-stats", [[String(a.joined), "Joined through your link"], [String(a.paying), "Paying now"], [euro(a.earned), "Earned in total"], [euro(a.owed), "Still to be paid to you"]]);
      $("af-freenote").textContent = (a.free ? "Room One is free until " + a.until + ". People who join before then pay nothing, so they bring no commission. From " + a.until + " every new member pays " + euro(a.price) + " a month: that is " + euro(per) + " a month for you, per person." : "Every member pays " + euro(a.price) + " a month: that is " + euro(per) + " a month for you, per person who stays.");
      var body = $("af-rows");
      if (!a.all) return;
      body.textContent = "";
      a.all.forEach(function (r) {
        body.appendChild(el("tr", null,
          el("td", { text: r.name + (r.username ? " @" + r.username : "") }),
          el("td", { text: r.email }),
          el("td", { class: "n", text: String(r.joined) }),
          el("td", { class: "n", text: euro(r.earned) }),
          el("td", { class: "n", text: euro(r.paid) }),
          el("td", { class: "n", text: euro(r.owed) }),
          el("td", null, r.owed > 0 ? el("button", { type: "button", text: "I paid this", onclick: function (ev) {
            var b = ev.target;
            if (b.getAttribute("data-sure") !== "1") { b.setAttribute("data-sure", "1"); b.textContent = "Press again: paid " + euro(r.owed) + "?"; return; }
            api("/api/admin/payout", { member: r.id }).then(loadAffiliate, fail);
          } }) : null)));
      });
      $("af-empty").hidden = a.all.length > 0;
    }, fail);
  }
  $("af-copy").addEventListener("click", function () { copyText($("af-url").value, $("af-copy")); });
  (function () {
    var bs = document.querySelectorAll("[data-copy]");
    for (var i = 0; i < bs.length; i++) (function (b) { b.addEventListener("click", function () { copyText($(b.getAttribute("data-copy")).value, b); }); })(bs[i]);
  })();

  /* ---------- your QR code: scan it to join and follow you ---------- */
  var SVGNS = "http://www.w3.org/2000/svg";
  function myLink() { return location.origin + "/r/" + S.me.username; }
  function qrSvg(text) {
    var q = qrcode(0, "M"); q.addData(text); q.make();
    var n = q.getModuleCount(), pad = 4, size = n + pad * 2, svg = document.createElementNS(SVGNS, "svg"), d = "";
    svg.setAttribute("viewBox", "0 0 " + size + " " + size); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "QR code for " + text);
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += "M" + (c + pad) + " " + (r + pad) + "h1v1h-1z";
    var bg = document.createElementNS(SVGNS, "rect"); bg.setAttribute("width", size); bg.setAttribute("height", size); bg.setAttribute("fill", "#fff");
    var path = document.createElementNS(SVGNS, "path"); path.setAttribute("d", d); path.setAttribute("fill", "#000");
    svg.appendChild(bg); svg.appendChild(path);
    return svg;
  }
  var qrBack = null;
  function openQr() {
    if (!S.me.username) { setStatus("Pick a username first, under Account."); go("account"); return; }
    if (typeof qrcode !== "function") { setStatus("The QR code could not load. Reload the page."); return; }
    qrBack = document.activeElement; closePop(true);
    var link = myLink(), box = $("qr-box"); box.textContent = ""; box.appendChild(qrSvg(link));
    $("qr-name").textContent = S.me.name; $("qr-handle").textContent = "@" + S.me.username + (S.me.lv ? ", level " + S.me.lv : ""); $("qr-link").textContent = link.replace(/^https?:\/\//, "");
    fillShare($("qrsheet").querySelector("[data-share]"));
    $("qrsheet").hidden = false; syncShade(); $("qr-copy").focus();
  }
  function closeQr() { if ($("qrsheet").hidden) return; $("qrsheet").hidden = true; syncShade(); if (qrBack && qrBack.focus && document.contains(qrBack)) qrBack.focus(); }
  $("qr-close").addEventListener("click", closeQr);
  $("qr-copy").addEventListener("click", function () { copyText(myLink(), $("qr-copy")); });
  $("qr-save").addEventListener("click", function () {
    // Draw the QR code with your name on a white card and save it as a picture.
    var q = qrcode(0, "M"); q.addData(myLink()); q.make();
    var n = q.getModuleCount(), cell = 12, pad = 4 * cell, w = n * cell + pad * 2, h = w + 120, cv = document.createElement("canvas");
    cv.width = w; cv.height = h; var g = cv.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.fillStyle = "#000";
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(pad + c * cell, pad + r * cell, cell, cell);
    g.textAlign = "center"; g.font = "600 30px sans-serif"; g.fillText(S.me.name, w / 2, w + 30);
    g.font = "22px sans-serif"; g.fillStyle = "#444"; g.fillText("@" + S.me.username + "  \u00b7  Room One", w / 2, w + 70);
    cv.toBlob(function (b) {
      if (!b) return;
      var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "room-one-" + S.me.username + ".png";
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }, "image/png");
  });
  document.addEventListener("click", function (ev) { var b = ev.target.closest && ev.target.closest("[data-qr]"); if (b) openQr(); });

  /* ---------- profile page ---------- */
  var profileFor = "";
  function section(title, kids) { return el("div", { class: "pv-sec" }, el("h2", { text: title }), kids); }
  function peopleRow(list, empty) {
    if (!list.length) return el("p", { class: "note", text: empty });
    var box = el("div", { class: "pv-people" });
    list.forEach(function (x) {
      box.appendChild(el("button", { type: "button", class: "pv-person", onclick: function () { openProfile(x.username || String(x.id)); } }, avatar(x, "sm"), el("span", { text: x.name })));
    });
    return box;
  }
  function workGrid(P) {
    var box = el("div", { class: "work-grid" });
    P.work.forEach(function (w) {
      var kids = [];
      if (w.photo) kids.push(el("img", { src: "/api/workphoto?id=" + w.id, alt: "", loading: "lazy" }));
      kids.push(el("b", { text: w.title }));
      if (w.about) kids.push(el("span", { text: w.about }));
      if (w.link) kids.push(el("a", { href: w.link, target: "_blank", rel: "noopener noreferrer nofollow", text: shortLink(w.link) }));
      box.appendChild(el.apply(null, ["div", { class: "work" }].concat(kids)));
    });
    return box;
  }
  function openProfile(u) {
    closeChat(); closePop(true);
    showView("profile");
    current = "view:profile"; profileFor = u;
    setBar("", "Profile", ""); setSpace("home"); setHash("u/" + u);
    syncPeople(); renderUnread();
    $("pv-body").textContent = ""; $("pv-acts").textContent = ""; $("pv-name").textContent = ""; $("pv-handle").textContent = ""; $("pv-counts").textContent = "";
    api("/api/profile?u=" + encodeURIComponent(u)).then(function (P) { if (profileFor === u) renderProfile(P); }, fail);
  }
  function renderProfile(P) {
    if (!P.self) current = "view:other";
    markNav();
    fillAv($("pv-av"), P, "huge");
    $("pv-name").textContent = P.name;
    $("pv-handle").textContent = [P.username ? "@" + P.username : "", P.lv ? "Level " + P.lv : "", levelOf(P), P.private ? "Private account" : ""].filter(Boolean).join(", ");
    var stats = el("div", { class: "pv-stats" });
    stats.appendChild(el("span", { class: "pv-stat" + (P.dealsDone ? " good" : "") }, icn("check"), el("b", { text: String(P.dealsDone || 0) }), P.dealsDone === 1 ? " deal done" : " deals done"));
    if (P.replyMins) stats.appendChild(el("span", { class: "pv-stat" }, icn("bolt"), "Replies in ", el("b", { text: P.replyMins < 60 ? P.replyMins + " min" : Math.round(P.replyMins / 60) + " h" })));
    if (P.avail) stats.appendChild(el("span", { class: "pv-stat avail" }, el("i", { class: "g-dot" }), "Available for work"));
    var oldStats = document.querySelector("#v-profile .pv-stats"); if (oldStats) oldStats.remove();
    $("pv-counts").parentNode.appendChild(stats);
    $("pv-counts").textContent = P.followers + (P.followers === 1 ? " follower, " : " followers, ") + P.following + " following" + (P.followsYou ? ". Follows you." : "");
    setBar("@", P.username || P.name, P.self ? "This is you." : "");
    var acts = $("pv-acts"); acts.textContent = "";
    if (P.self) { acts.appendChild(el("button", { type: "button", class: "btn", text: "My QR code", onclick: openQr })); acts.appendChild(el("button", { type: "button", class: "btn ghost", text: "Edit my profile", onclick: function () { go("account"); } })); }
    else {
      var fb = el("button", { type: "button", class: "btn" + (P.follow ? " ghost" : ""), text: followText(P) });
      fb.addEventListener("click", function () { doFollow(P, function () { openProfile(profileFor); }); });
      acts.appendChild(fb);
      if (P.canMessage) acts.appendChild(el("button", { type: "button", class: "btn ghost", text: "Message", onclick: function () { openDM(person(P.id) || P); } }));
      acts.appendChild(el("button", { type: "button", class: "btn ghost icon-only", "aria-label": "Report or block", text: "···", onclick: function () { safetyMenu(P); } }));
    }
    if (P.self) acts.appendChild(el("button", { type: "button", class: "btn ghost", text: "How it works", onclick: function () { openTour(0); } }));
    acts.appendChild(el("button", { type: "button", class: "btn ghost", text: "See the card", onclick: function () { openPop(P.self ? meAsPerson() : (person(P.id) || P)); } }));
    var body = $("pv-body"); body.textContent = "";
    if (!P.open) {
      body.appendChild(el("div", { class: "lockbox" }, el("b", { text: "This account is private." }), el("span", { text: "Follow " + handleOf(P) + ". When they accept, you see their bio, skills, links and work." })));
      return;
    }
    if (P.blocked) body.appendChild(el("p", { class: "note", text: "You blocked " + P.name + ". Tap ··· to unblock." }));
    if (P.bio) body.appendChild(section("About", el("p", { class: "pv-bio", text: P.bio })));
    if (P.proven && P.proven.length) {
      var pw = el("div", { class: "proven" });
      P.proven.forEach(function (d) { pw.appendChild(el("div", { class: "pw-row" }, icn("check"), el("span", null, el("b", { text: d.title }), el("small", { text: "For " + d.for + " · " + new Date(d.ts).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) })))); });
      body.appendChild(section("Proven work", pw));
    }
    if (P.skills.length) { var sk = el("div", { class: "vc-skills" }); P.skills.forEach(function (x) { sk.appendChild(el("span", { class: "chip", text: x })); }); body.appendChild(section("Skills", sk)); }
    var card = el("div", { class: "pop-card" });
    [["Builds", P.builds], ["Looks for", P.seeking], ["Can help with", P.offering]].forEach(function (x) { if (x[1]) card.appendChild(el("div", null, el("span", { class: "k", text: x[0] }), el("span", { text: x[1] }))); });
    if (card.childNodes.length) body.appendChild(section("Now", card));
    var so = el("div", { class: "vc-social" }); socialLinks(so, P.socials);
    if (so.childNodes.length) body.appendChild(section("Links", so));
    body.appendChild(section("Work", P.work.length ? workGrid(P) : el("p", { class: "note", text: P.self ? "Nothing yet. Add your work under Edit my profile." : "Nothing to show yet." })));
    body.appendChild(section("Followers", peopleRow(P.followerList, "No followers yet.")));
    body.appendChild(section("Following", peopleRow(P.followingList, "Not following anyone yet.")));
    if (!P.bio && !P.skills.length && P.self) body.insertBefore(el("p", { class: "note", text: "Your profile is still empty. Press Edit my profile to add a photo, bio, skills and links." }), body.firstChild);
  }

  /* ---------- account ---------- */
  var nameFilled = false, pfFilled = false, wkShot = null;
  function postForm(path, fd) {
    return fetch(path, { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) {
      if (r.status === 401) { try { localStorage.removeItem("ro_cache1"); } catch (e) { /* ignore */ } location.href = "/login"; throw new Error("Signed out."); }
      return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.error) || "Something went wrong. Try again."); return j; });
    });
  }
  function loadMine() {
    if (!S) return;
    api("/api/profile?u=" + S.me.id).then(function (P) {
      var rows = $("work-rows"); rows.textContent = "";
      P.work.forEach(function (w) {
        var x = el("button", { type: "button", class: "btn ghost sm", text: "Remove" });
        x.addEventListener("click", function () {
          if (x.getAttribute("data-sure") !== "1") { x.setAttribute("data-sure", "1"); x.textContent = "Press again"; return; }
          api("/api/work/delete", { id: w.id }).then(loadMine, fail);
        });
        rows.appendChild(el("div", { class: "row" },
          el("span", { class: "wk-t" }, w.photo ? el("img", { src: "/api/workphoto?id=" + w.id, alt: "" }) : null, el("span", null, el("b", { text: w.title }), w.link ? el("small", { text: shortLink(w.link) }) : null)), x));
      });
      var rq = $("follow-req"); rq.textContent = "";
      (P.requests || []).forEach(function (q) {
        rq.appendChild(el("div", { class: "row" }, el("span", { class: "wk-t" }, avatar(q, "sm"), el("b", { text: q.name })),
          el("span", { class: "acts" },
            el("button", { type: "button", class: "btn sm", text: "Accept", onclick: function () { api("/api/follow/answer", { id: q.id, yes: true }).then(function () { loadMine(); load(); }, fail); } }),
            el("button", { type: "button", class: "btn ghost sm", text: "Decline", onclick: function () { api("/api/follow/answer", { id: q.id, yes: false }).then(function () { loadMine(); load(); }, fail); } }))));
      });
      if (P.followerList.length) rq.appendChild(el("div", { class: "pv-sec" }, el("span", { class: "label", text: "Your followers" }), peopleRow(P.followerList, "")));
    }, fail);
  }
  $("av-file").addEventListener("change", function () {
    var f = this.files && this.files[0]; this.value = "";
    if (!f) return;
    setStatus("Uploading your photo…");
    shrink(f, 640).then(function (r) {
      var fd = new FormData(); fd.append("w", r.w); fd.append("h", r.h); fd.append("file", r.blob, "me.jpg");
      return postForm("/api/account/avatar", fd);
    }).then(function () { setStatus("Your photo is saved."); return load(); }, fail);
  });
  $("av-remove").addEventListener("click", function () { api("/api/account/avatar/remove", {}).then(function () { setStatus("Photo removed."); return load(); }, fail); });
  $("profile-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var so = {};
    SOCIAL.forEach(function (x) { so[x[0]] = $("pf-" + x[0]).value.trim(); });
    api("/api/account/profile", { bio: $("pf-bio").value, skills: $("pf-skills").value, socials: so, private: $("pf-private").checked, notify: $("pf-notify").checked }).then(function (j) {
      SOCIAL.forEach(function (x) { $("pf-" + x[0]).value = j.socials[x[0]] || ""; });
      setStatus("Your profile is saved."); taskDoneAt("profile"); return load();
    }, fail);
  });
  $("pf-card").addEventListener("click", function () { openPop(meAsPerson()); });
  $("wk-file").addEventListener("change", function () {
    var f = this.files && this.files[0]; this.value = "";
    if (!f) return;
    shrink(f).then(function (r) { wkShot = r; $("wk-photo-btn").firstChild.textContent = "Photo added. Change it"; }, function (e) { wkShot = null; fail(e); });
  });
  $("work-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var fd = new FormData();
    fd.append("title", $("wk-title").value); fd.append("link", $("wk-link").value); fd.append("about", $("wk-about").value);
    if (wkShot) { fd.append("w", wkShot.w); fd.append("h", wkShot.h); fd.append("file", wkShot.blob, "work.jpg"); }
    postForm("/api/work", fd).then(function () {
      $("wk-title").value = ""; $("wk-link").value = ""; $("wk-about").value = ""; wkShot = null; $("wk-photo-btn").firstChild.textContent = "Add a photo";
      setStatus("Added to your work."); loadMine();
    }, fail);
  });
  function renderAccount() {
    $("account-no").textContent = S.me.name;
    $("account-email").textContent = (S.me.username ? "@" + S.me.username + ", " : "") + S.me.email;
    $("account-state").textContent = "Member " + no(S.me.id).toLowerCase() + ". " + (S.me.admin ? "Owner." : (S.me.free ? "Free account, for good." : ""));
    fillAv($("pf-av"), meAsPerson(), "huge");
    $("av-remove").hidden = !S.me.av;
    $("pf-level").textContent = S.me.admin ? "Owner" : (LEVEL[S.me.level] || LEVEL[0]);
    $("follow-counts").textContent = S.me.followers + (S.me.followers === 1 ? " follower, " : " followers, ") + S.me.following + " following." + (S.me.requests ? " " + S.me.requests + (S.me.requests === 1 ? " person asks" : " people ask") + " to follow you." : "");
    if (!pfFilled) {
      $("pf-bio").value = S.me.bio; $("pf-skills").value = S.me.skills.join(", "); $("pf-private").checked = S.me.private; $("pf-notify").checked = S.me.notify !== false;
      SOCIAL.forEach(function (x) { $("pf-" + x[0]).value = S.me.socials[x[0]] || ""; });
      pfFilled = true;
    }
    if (!nameFilled) { $("account-name").value = S.me.name; $("account-username").value = S.me.username; $("card-builds").value = S.me.builds; $("card-seeking").value = S.me.seeking; $("card-offering").value = S.me.offering; nameFilled = true; }
  }
  $("card-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    api("/api/account/card", { builds: $("card-builds").value, seeking: $("card-seeking").value, offering: $("card-offering").value }).then(function () { setStatus("Your card is saved."); return load(); }, fail);
  });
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
      LEVEL.forEach(function (name, i) {
        var o = el("option", { value: String(i), text: name });
        if (i === Math.min(LEVEL.length - 1, m.level)) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener("change", function () {
        api("/api/admin/level", { member: m.id, level: Number(sel.value) }).then(load, fail);
      });
      var state = m.status === "closed" ? "Closed" : (!m.verified ? "Email not confirmed" : (m.owner ? "Owner" : (m.free ? "Free account" : (m.sub ? "Paying" : "Not paid"))));
      body.appendChild(el("tr", null,
        el("td", { class: "n", text: no(m.id) }),
        el("td", { class: "mem-who" }, el("b", { text: m.name }), m.username ? el("small", { text: " @" + m.username }) : null,
          m.onboarded ? el("span", { class: "mem-about" }, el("span", { text: m.door + (m.builds ? ": " + m.builds : "") }), m.offering ? el("span", { text: "Offers: " + m.offering }) : null, m.seeking ? el("span", { text: "Needs: " + m.seeking }) : null)
            : el("span", { class: "mem-about note", text: m.owner ? "" : "Has not answered the questions yet." })),
        el("td", { text: m.email }),
        el("td", { text: state }),
        el("td", { class: "n", text: !S.big30 ? "From " + (S.big30From || "1 January") : m.day > 30 ? "Done" : Math.max(0, m.day) + "/30" }),
        el("td", { class: "n", text: String(m.logged) }),
        el("td", { class: "n", text: String(m.ontime) }),
        el("td", null, sel),
        el("td", null, m.owner || m.id === S.me.id || m.status === "closed" ? null : el("button", { type: "button", text: "Message", onclick: function () {
          var p = person(m.id) || { id: m.id, name: m.name, username: m.username, level: m.level };
          openDM(p);
        } })),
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
  /* ---------- before you enter: who you are, in a few questions, one at a time ---------- */
  var OB_SKILLS = {
    dropship: ["Product research", "Shopify", "Meta ads", "TikTok ads", "Video"], brand: ["Branding", "Shopify", "Design", "Content", "Ads"],
    developer: ["Websites", "Shopify", "Apps", "Design", "SEO"], closing: ["Closing", "Sales calls", "Follow-up", "CRM"],
    coldcall: ["Cold calling", "Booking meetings", "Scripts", "Lead lists"], affiliate: ["Content", "Social media", "Sales", "Ads"],
    content: ["Video editing", "Short videos", "Copywriting", "Design", "UGC"], freelance: ["Design", "Video editing", "Copywriting", "Websites", "VA"],
    crypto: ["Community", "Content", "Trading", "Web3"], other: ["Sales", "Design", "Video", "Websites", "Marketing"]
  };
  var OB_NEEDS = ["Clients", "A video editor", "A website", "A closer", "A partner", "Feedback on my work", "Someone to learn from"];
  var OB_HINT = {
    dropship: "Example: a store with one product for dog owners", brand: "Example: my own streetwear brand", developer: "Example: websites for local businesses",
    closing: "Example: closing calls for a fitness coach", coldcall: "Example: booking meetings for a roofing company", affiliate: "Example: promoting one skincare brand",
    content: "Example: short ads for webshops", freelance: "Example: logo design for small brands", crypto: "Example: growing the community of a new project", other: "Example: what you work on, in one line"
  };
  var ob = null;
  function obStart() {
    var me = S.me;
    return { i: 0, door: me.door || "", builds: me.builds || "", offering: me.offering || "", skills: (me.skills || []).slice(),
      seeking: me.seeking || "", link: "", err: "", busy: false,
      wake: me.wake || "07:00", rows: null };
  }
  var OB_STEPS = ["hi", "door", "builds", "offer", "need", "you"];
  function renderOnboard() {
    var box = $("ob"), need = !S.me.onboarded && !preview;
    document.body.classList.toggle("onboarding", need);
    box.hidden = !need; $("app").hidden = need;
    if (!need) { ob = null; box.textContent = ""; return; }
    if (!ob) ob = obStart();
    var key = OB_STEPS[ob.i] + ":" + ob.err + ":" + ob.busy + ":" + (S.me.av || 0);
    if (box.getAttribute("data-step") === key) return; // the page refreshes; a form you type in is left alone
    box.setAttribute("data-step", key); drawOnboard();
  }
  function obGo(n) { ob.err = ""; ob.i = Math.max(0, Math.min(OB_STEPS.length - 1, n)); $("ob").removeAttribute("data-step"); drawOnboard(); window.scrollTo(0, 0); }
  function drawOnboard() {
    var box = $("ob"), st = OB_STEPS[ob.i], me = S.me, first = String(me.name || "").split(" ")[0];
    box.textContent = "";
    var top = el("div", { class: "ob-top" }, el("span", { class: "ob-logo", "aria-hidden": "true" }, el("b", { text: "Room One" })),
      ob.i > 0 ? el("span", { class: "ob-count", text: ob.i + " of " + (OB_STEPS.length - 1) }) : null);
    var bar = el("div", { class: "ob-bar", "aria-hidden": "true" }, el("i")); bar.firstChild.style.width = (ob.i / (OB_STEPS.length - 1) * 100) + "%";
    var card = el("form", { class: "ob-card", novalidate: "" });
    var acts = el("div", { class: "ob-acts" });
    function back() { if (ob.i > 0) acts.appendChild(el("button", { type: "button", class: "ob-back", text: "Back", onclick: function () { obGo(ob.i - 1); } })); }
    function next(label, ok) { acts.appendChild(el("button", { type: "submit", class: "btn ob-next", text: label || "Continue", disabled: ob.busy ? "" : null })); card.addEventListener("submit", function (e) { e.preventDefault(); if (ok && ok() === false) return; if (ob.i === OB_STEPS.length - 1) obFinish(); else obGo(ob.i + 1); }); }
    function q(title, sub) { card.appendChild(el("h1", { class: "ob-q", text: title })); if (sub) card.appendChild(el("p", { class: "ob-sub", text: sub })); }
    function field(prop, label, hint, max) {
      var t = el("textarea", { class: "ob-in", rows: "2", maxlength: String(max || 160), placeholder: hint || "", "aria-label": label });
      t.value = ob[prop]; t.addEventListener("input", function () { ob[prop] = t.value; });
      t.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); card.requestSubmit(); } });
      card.appendChild(t); return t;
    }
    function chips(list, has, toggle) {
      var w = el("div", { class: "ob-chips" });
      list.forEach(function (c) {
        var b = el("button", { type: "button", class: "ob-chip", "aria-pressed": has(c) ? "true" : "false", text: c });
        b.addEventListener("click", function () { toggle(c); b.setAttribute("aria-pressed", has(c) ? "true" : "false"); });
        w.appendChild(b);
      });
      card.appendChild(w);
    }
    var need = function (prop, msg) { return function () { if (String(ob[prop]).trim().length < 3) { ob.err = msg; $("ob").removeAttribute("data-step"); drawOnboard(); return false; } }; };
    if (st === "hi") {
      q("Welcome, " + first + ".", "Before you go in, tell the room who you are. Five quick questions, one minute. Then you are in Room One and you can chat with everyone inside.");
      card.appendChild(el("ul", { class: "ob-list" }, el("li", { text: "What you do and what you are building" }), el("li", { text: "What you can do for others, and what you need" }), el("li", { text: "Your photo and one link" })));
      next("Let's go");
    } else if (st === "door") {
      q("What do you do?", "Pick the one that fits you best. You can change it later.");
      var tiles = el("div", { class: "ob-tiles" });
      (S.doors || []).forEach(function (d) {
        var b = el("button", { type: "button", class: "ob-tile" + (ob.door === d.key ? " on" : ""), "aria-pressed": ob.door === d.key ? "true" : "false" }, el("b", { text: d.name }), d.line ? el("span", { text: d.line }) : null);
        b.addEventListener("click", function () { if (ob.door !== d.key) { ob.door = d.key; ob.rows = null; } obGo(ob.i + 1); });
        tiles.appendChild(b);
      });
      card.appendChild(tiles);
      if (ob.door) next("Continue");
    } else if (st === "builds") {
      q("What are you building right now?", "One line. The thing you spend your days on.");
      var f1 = field("builds", "What you are building", OB_HINT[ob.door] || OB_HINT.other); setTimeout(function () { f1.focus(); }, 30);
      next("Continue", need("builds", "Write a few words about what you are building."));
    } else if (st === "offer") {
      q("What can you do for others?", "Members come to you for this. Pick your skills and say it in one line.");
      chips(OB_SKILLS[ob.door] || OB_SKILLS.other, function (c) { return ob.skills.indexOf(c) > -1; }, function (c) { var k = ob.skills.indexOf(c); if (k > -1) ob.skills.splice(k, 1); else if (ob.skills.length < 8) ob.skills.push(c); });
      field("offering", "What you can do for others", "Example: I edit short videos that sell");
      next("Continue", need("offering", "Write a few words about what you can do for others."));
    } else if (st === "need") {
      q("What do you need right now?", "Be honest. This is how the right people find you.");
      chips(OB_NEEDS, function (c) { return ob.seeking.toLowerCase().indexOf(c.toLowerCase()) > -1; }, function (c) {
        var low = ob.seeking.toLowerCase(), k = low.indexOf(c.toLowerCase());
        if (k > -1) ob.seeking = (ob.seeking.slice(0, k) + ob.seeking.slice(k + c.length)).replace(/^[,\s]+|[,\s]+$/g, "").replace(/,\s*,/g, ",");
        else ob.seeking = ob.seeking.trim() ? ob.seeking.trim().replace(/[,.]$/, "") + ", " + c : c;
        var t = card.querySelector(".ob-in"); if (t) t.value = ob.seeking;
      });
      field("seeking", "What you need", "Example: my first 10 clients");
      next("Continue", need("seeking", "Write a few words about what you need."));
    } else if (st === "you") {
      q("Show who you are", "A face and one link. People work with people they can see. Both are optional.");
      var row = el("div", { class: "ob-you" });
      var av = avatar(meAsPerson(), "big"); av.classList.add("ob-av");
      var pick = el("button", { type: "button", class: "btn ghost small", text: me.av ? "Change photo" : "Add a photo", onclick: function () { $("av-file").click(); } });
      row.appendChild(av); row.appendChild(el("div", { class: "ob-you-t" }, el("b", { text: me.name }), pick));
      card.appendChild(row);
      var ln = el("input", { class: "ob-in ob-one", type: "url", inputmode: "url", maxlength: "200", placeholder: "Instagram, TikTok, X, LinkedIn or your site", "aria-label": "One link to your work" });
      ln.value = ob.link; ln.addEventListener("input", function () { ob.link = ln.value; var nb = card.querySelector(".ob-next"); });
      card.appendChild(el("label", { class: "ob-label", text: "One link to you or your work" })); card.appendChild(ln);
      next(ob.busy ? "One moment…" : "Enter Room One");
    } else if (st === "day") {
      q("Your day, every day", "Your GM time first, then what you do each day. These come back on My work, at your times.");
      if (!ob.rows) ob.rows = (DAILY[ob.door] || DAILY.other).map(function (x) { return { text: x[0], at: x[1] }; });
      var list = el("div", { class: "routine" });
      var wk = el("input", { type: "time", value: ob.wake, "aria-label": "GM time" }); wk.addEventListener("input", function () { ob.wake = wk.value; });
      list.appendChild(el("div", { class: "rrow gm" }, wk, el("span", { class: "rtext", text: "Say GM in #room-one" })));
      ob.rows.forEach(function (r, n) {
        var t = el("input", { type: "time", value: r.at, "aria-label": "Time" }), x = el("input", { maxlength: "140", value: r.text, placeholder: "What you do", "aria-label": "Task" });
        t.addEventListener("input", function () { r.at = t.value; }); x.addEventListener("input", function () { r.text = x.value; });
        list.appendChild(el("div", { class: "rrow" }, t, x, el("button", { type: "button", class: "x", "aria-label": "Remove", text: "Remove", onclick: function () { ob.rows.splice(n, 1); $("ob").removeAttribute("data-step"); drawOnboard(); } })));
      });
      if (ob.rows.length < 10) list.appendChild(el("button", { type: "button", class: "btn ghost small", text: "+ Add a daily task", onclick: function () { ob.rows.push({ text: "", at: "" }); $("ob").removeAttribute("data-step"); drawOnboard(); } }));
      card.appendChild(list);
      next(ob.busy ? "One moment…" : "Enter Room One");
    }
    if (ob.err) card.appendChild(el("p", { class: "ob-err", role: "alert", text: ob.err }));
    back();
    card.appendChild(acts);
    box.appendChild(top); box.appendChild(bar); box.appendChild(card);
  }
  function first0() { return String(S.me.name || "").split(" ")[0]; }
  function lc(t) { t = String(t || "").trim().replace(/[.!]+$/, ""); return /^(I\b|I'|[A-Z]{2})/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1); }
  function obFinish() {
    if (ob.busy) return;
    ob.busy = true; ob.err = ""; $("ob").removeAttribute("data-step"); drawOnboard();
    var p = api("/api/onboard", { door: ob.door, builds: ob.builds, offering: ob.offering, skills: ob.skills, seeking: ob.seeking, link: ob.link.trim() });
    var hello = "Hey, I'm " + first0() + ". " + "I'm building " + lc(ob.builds) + ". I can help with " + lc(ob.offering) + ". Right now I need " + lc(ob.seeking) + ".";
    p.then(function () { ob = null; quiz = null; editingPlan = false; editingRoutine = false; routineDraft = null; return load(); }).then(function () {
      openHomeRoom("roomone"); window.scrollTo(0, 0);
      if (!$("compose").hidden) { $("compose-text").value = hello; grow(); if (!narrow()) $("compose-text").focus(); setStatus("You are in. Say hi: your intro is ready, press Send."); }
    }, function (e) {
      ob.busy = false; ob.err = (e && e.message) || "That did not work. Try again.";
      if (/link/i.test(ob.err)) ob.i = OB_STEPS.indexOf("you");
      $("ob").removeAttribute("data-step"); drawOnboard();
    });
  }
  /* ---------- your network: the column on the right, and the faces on top of Home on a phone ---------- */
  function others() { return (S.people || []).filter(function (p) { return p.id !== S.me.id; }); }
  function netRow(p, withFollow) {
    var row = el("div", { class: "xrow" });
    var who = el("button", { type: "button", class: "xwho", onclick: function () { openPop(p); } }, avatar(p, "md"),
      el("span", { class: "xname" }, el("b", { text: p.name }), el("small", { text: p.username ? "@" + p.username : (p.builds || "") })));
    row.appendChild(who);
    if (withFollow) {
      var f = el("button", { type: "button", class: "btn small xfollow", text: "Follow" });
      f.addEventListener("click", function () { f.disabled = true; api("/api/follow", { id: p.id, on: true }).then(function () { return load(); }, fail); });
      row.appendChild(f);
    }
    return row;
  }
  function renderFound() {
    var q = $("x-search").value.trim().toLowerCase(), box = $("x-found");
    box.textContent = "";
    if (!q) { box.hidden = true; return; }
    var hits = others().filter(function (p) { return haystack(p).indexOf(q) > -1; }).slice(0, 6);
    box.hidden = false;
    if (!hits.length) { box.appendChild(el("p", { class: "note", text: "Nobody yet." })); return; }
    hits.forEach(function (p) { box.appendChild(netRow(p, false)); });
  }
  function renderNet() {
    var all = others(), n = all.length + 1;
    var me = S.me, mine = el("button", { type: "button", class: "xme-in", onclick: null }, avatar(meAsPerson(), "md"), el("span", { class: "xname" }, el("b", { text: me.name }), el("small", { text: "@" + (me.username || "") })));
    $("x-me").textContent = ""; $("x-me").appendChild(mine.firstChild); $("x-me").appendChild(mine.firstChild);
    var on = $("open-nav"), dot = $("nav-dot"); on.textContent = ""; on.appendChild(avatar(meAsPerson(), "sm")); on.appendChild(dot); on.classList.add("me-btn");
    // Room One: the network in one card
    var rc = $("x-room"); rc.textContent = "";
    var faces = el("div", { class: "xfaces" }); all.slice(0, 5).forEach(function (p) { faces.appendChild(avatar(p, "md")); });
    rc.appendChild(el("h2", { text: "Your network" }));
    rc.appendChild(el("p", { class: "xcount" }, el("b", { text: n.toLocaleString() }), " " + (n === 1 ? "member" : "members")));
    if (all.length) rc.appendChild(faces);
    rc.appendChild(el("button", { type: "button", class: "btn small ghost xinvite", text: "Invite people", onclick: function () { roadMark("link"); openQr(); } }));
    // who to follow
    var fc = $("x-follow"); fc.textContent = "";
    var mts = (S.me.seeking || S.me.offering) ? matchesToday() : [];
    var sug = mts.length ? mts.map(function (x) { return x.p; }) : all.filter(function (p) { return !p.follow && !isBlocked(p.id); }).slice(0, 4);
    fc.hidden = !sug.length;
    if (sug.length) { fc.appendChild(el("h2", { text: mts.length ? "Your matches today" : "Grow your network" })); sug.forEach(function (p) { fc.appendChild(netRow(p, true)); }); if (mts.length) fc.appendChild(el("button", { type: "button", class: "btn small ghost xinvite", text: "See all in People", onclick: function () { setSpace("home"); go("direct"); } })); }
    // the faces on a phone
    var st = $("story"); st.textContent = "";
    st.appendChild(el("button", { type: "button", class: "st st-add", "aria-label": "Invite people", onclick: function () { roadMark("link"); openQr(); } }, el("span", { class: "st-ring" }, el("span", { class: "st-plus", text: "+" })), el("small", { text: "Invite" })));
    all.slice(0, 30).forEach(function (p) {
      st.appendChild(el("button", { type: "button", class: "st", onclick: function () { openPop(p); } }, el("span", { class: "st-ring" + (p.follow ? "" : " new") }, avatar(p, "md")), el("small", { text: String(p.name).split(" ")[0] })));
    });
    renderFound();
  }
  /* ---------- new: icons for the new parts ---------- */
  var IC = {
    home: '<path d="M2.5 7.3L8 2.8l5.5 4.5V13a.8.8 0 0 1-.8.8H9.8V10H6.2v3.8H3.3a.8.8 0 0 1-.8-.8z"/>',
    pen: '<path d="M10.6 2.9l2.5 2.5-7.6 7.6-3.2.7.7-3.2z"/><path d="M9.2 4.3l2.5 2.5"/>',
    bolt: '<path d="M9 1.8L3.6 9h4l-.8 5.2L12.4 7h-4z"/>',
    gift: '<rect x="2.2" y="6.2" width="11.6" height="7.4" rx="1.4"/><path d="M1.6 4.2h12.8v2H1.6zM8 4.2v9.4M8 4.2C7 2.2 4.6 2.2 4.6 3.4S7 4.2 8 4.2zm0 0c1-2 3.4-2 3.4-.8S9 4.2 8 4.2z"/>',
    spark: '<path d="M8 1.8v3M8 11.2v3M1.8 8h3M11.2 8h3M3.6 3.6l2 2M10.4 10.4l2 2M12.4 3.6l-2 2M5.6 10.4l-2 2"/>',
    search: '<circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4l3.6 3.6"/>',
    deal: '<circle cx="8" cy="8" r="6.2"/><path d="M10.5 5.5a3 3 0 1 0 0 5M4.6 7.2h4.2M4.6 8.8h4.2"/>',
    user: '<circle cx="8" cy="5.3" r="2.8"/><path d="M2.6 14c.5-2.9 2.6-4.5 5.4-4.5s4.9 1.6 5.4 4.5"/>',
    target: '<circle cx="8" cy="8" r="6.2"/><circle cx="8" cy="8" r="3.2"/><circle cx="8" cy="8" r=".7"/>',
    bell: '<path d="M4 11.5V7.2a4 4 0 0 1 8 0v4.3l1.2 1.2H2.8zM6.6 14h2.8"/>',
    shield: '<path d="M8 1.8l5 1.9v3.9c0 3-2 5.3-5 6.6-3-1.3-5-3.6-5-6.6V3.7z"/><path d="M5.8 8l1.5 1.5 2.9-3"/>',
    check: '<path d="M3.2 8.4l3 3 6.6-6.8"/>'
  };
  function icn(n) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 16 16"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true");
    s.innerHTML = IC[n] || ""; return s;
  }
  function isBlocked(id) { return !!(S && S.me.blocked && S.me.blocked.indexOf(id) > -1); }
  function firstName(p) { return String((p && p.name) || "").split(" ")[0]; }
  function euroShort(c) { return c ? "€" + (c / 100).toLocaleString(undefined, { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) : "No price"; }
  function niceDate(d) { if (!d) return ""; var a = d.split("-"); return new Date(Date.UTC(+a[0], a[1] - 1, +a[2], 12)).toLocaleDateString(undefined, { day: "numeric", month: "short" }); }

  /* ---------- a small sheet with choices (report, block, edit) ---------- */
  var sheetBack = null;
  function openMenu(title, items, body) {
    var box = $("msheet"); box.textContent = ""; sheetBack = document.activeElement;
    var card = el("div", { class: "ms-card" });
    card.appendChild(el("div", { class: "ms-head" }, el("b", { text: title }), el("button", { type: "button", class: "ms-x", "aria-label": "Close", text: "×", onclick: closeMenu })));
    if (body) card.appendChild(body);
    (items || []).forEach(function (it) {
      card.appendChild(el("button", { type: "button", class: "ms-item" + (it.danger ? " danger" : ""), onclick: function () { if (!it.keep) closeMenu(); it.fn(); } },
        it.icon ? icn(it.icon) : null, el("span", null, el("b", { text: it.label }), it.sub ? el("small", { text: it.sub }) : null)));
    });
    box.appendChild(card);
    box.hidden = false;
    box.onclick = function (e) { if (e.target === box) closeMenu(); };
    var f = card.querySelector("input,textarea,.ms-item"); if (f && !narrow()) f.focus();
  }
  function closeMenu() { var box = $("msheet"); if (box.hidden) return; box.hidden = true; box.textContent = ""; if (sheetBack && sheetBack.focus) try { sheetBack.focus(); } catch (e) { /* ignore */ } }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeMenu(); } });

  /* ---------- safety: report and block ---------- */
  function reportFlow(p, msgId) {
    var why = ["Spam", "Scam or fake", "Rude or abusive", "Something else"];
    openMenu("Report " + firstName(p), why.map(function (w) {
      return { label: w, fn: function () { api("/api/report", { id: p.id, message: msgId || null, why: w }).then(function () { setStatus("Thanks. We got your report and look at it."); }, fail); } };
    }), el("p", { class: "note ms-note", text: "Only the Room One team sees who reported. " + firstName(p) + " is not told." }));
  }
  function blockFlow(p, then) {
    var on = !isBlocked(p.id);
    openMenu(on ? "Block " + firstName(p) + "?" : "Unblock " + firstName(p) + "?", [{
      label: on ? "Block" : "Unblock", danger: on, icon: "shield",
      sub: on ? "You stop seeing their posts and messages. They can't message you or see you in People." : "You see each other again.",
      fn: function () { api("/api/block", { id: p.id, on: on }).then(function () { setStatus(on ? firstName(p) + " is blocked." : firstName(p) + " is unblocked."); return load(); }).then(function () { if (then) then(); if (chat.room) poll(true); }, fail); }
    }]);
  }
  function safetyMenu(p, msgId) {
    openMenu(p.name, [
      { label: "Report", icon: "shield", sub: msgId ? "Report this post" : "Report this person", fn: function () { reportFlow(p, msgId); } },
      { label: isBlocked(p.id) ? "Unblock" : "Block", icon: "shield", danger: !isBlocked(p.id), fn: function () { blockFlow(p); } }
    ]);
  }

  /* ---------- people: matches, available, search ---------- */
  var availOnly = false;
  function matchesToday() {
    var me = S.me, want = words(me.seeking), give = words(gives(me));
    var they = S.people.filter(function (p) { return (p.level >= 1 || p.owner) && (!p.private || p.follow === "ok") && !isBlocked(p.id); });
    var scored = they.map(function (p) {
      var a = overlap(want, words(gives(p))), b = overlap(words(p.seeking), give);
      return { p: p, a: a, b: b, s: a * 2 + b + (p.avail ? 0.5 : 0) };
    }).filter(function (x) { return x.a + x.b > 0; }).sort(function (x, y) { return y.s - x.s; }).slice(0, 9);
    // a new three every day from your best fits
    var seed = Number(String(S.today || "").replace(/-/g, "")) || 1;
    scored.forEach(function (x) { x.r = ((x.p.id * 9301 + seed * 49297) % 233280) / 233280 + (9 - x.s) * 0.02; });
    var pick = scored.sort(function (x, y) { return x.r - y.r; }).slice(0, 3);
    pick.forEach(function (x) {
      x.why = x.a ? "Can help with what you look for" + (x.p.offering ? ": " + x.p.offering : (x.p.skills || []).length ? ": " + x.p.skills.slice(0, 3).join(", ") : "")
        : "Looks for what you do: " + x.p.seeking;
    });
    return pick;
  }
  function sayHi(p, line) {
    openDM(p);
    $("compose-text").value = "Hi " + firstName(p) + ", Room One matched us. " + (line || "") ; grow();
    if (!narrow()) $("compose-text").focus();
  }
  function personRowNew(p) {
    var row = el("div", { class: "prow" });
    row.appendChild(el("button", { type: "button", class: "prow-who", onclick: function () { openPop(p); } },
      avatar(p, "md"),
      el("span", { class: "prow-txt" },
        el("b", null, p.name, p.avail ? el("span", { class: "avail-tag", text: "Available" }) : null),
        el("small", { text: [p.username ? "@" + p.username : "", (p.skills || []).slice(0, 3).join(", ") || p.offering || p.builds || ""].filter(Boolean).join(" · ") }))));
    if (rank() >= 1) row.appendChild(el("button", { type: "button", class: "btn small", text: "Message", onclick: function () { openDM(p); } }));
    return row;
  }
  function renderDirect() {
    if (!S) return;
    $("avail-me").checked = !!S.me.avail;
    $("pp-avail").setAttribute("aria-pressed", availOnly ? "true" : "false");
    // matches
    var mt = $("match-today"); mt.textContent = "";
    if (!S.me.seeking && !S.me.offering && !(S.me.skills || []).length) {
      mt.appendChild(el("div", { class: "match-empty" }, el("p", { text: "Tell us what you look for and what you can do. Then we match you with the right people every day." }),
        el("button", { type: "button", class: "btn small", text: "Fill in my card", onclick: function () { go("account"); } })));
    } else {
      var ms = matchesToday();
      if (!ms.length) mt.appendChild(el("p", { class: "note", text: "No match yet. As more people join, your matches show up here." }));
      ms.forEach(function (x) {
        mt.appendChild(el("article", { class: "mcard" },
          el("button", { type: "button", class: "mc-top", onclick: function () { openPop(x.p); } }, avatar(x.p, "big"),
            el("b", { text: x.p.name }), el("small", { text: x.p.username ? "@" + x.p.username : "" })),
          el("p", { class: "mc-why", text: x.why }),
          rank() >= 1 ? el("button", { type: "button", class: "btn small", text: "Say hi", onclick: function () { sayHi(x.p); } }) : null));
      });
    }
    // search
    var box = $("direct-rows"), q = peopleFilter.toLowerCase().replace(/^@/, "");
    var list = S.people.filter(function (p) { return (p.level >= 1 || p.owner) && !isBlocked(p.id) && (!availOnly || p.avail) && (!q || haystack(p).indexOf(q) > -1); });
    list.sort(function (a, b) { return (b.avail ? 1 : 0) - (a.avail ? 1 : 0); });
    box.textContent = "";
    list.slice(0, 100).forEach(function (p) { box.appendChild(personRowNew(p)); });
    $("direct-empty").hidden = list.length > 0;
    $("direct-empty").textContent = availOnly ? "Nobody is marked available right now." : q ? "Nobody found for \"" + peopleFilter + "\". Try another skill." : "No other members yet.";
  }
  $("avail-me").addEventListener("change", function () {
    var on = $("avail-me").checked;
    api("/api/avail", { on: on }).then(function () { S.me.avail = on; setStatus(on ? "You're available. Others see your green dot." : "You're not shown as available."); }, function (e) { $("avail-me").checked = !on; fail(e); });
  });
  $("pp-avail").addEventListener("click", function () { availOnly = !availOnly; renderDirect(); });

  /* ---------- deals ---------- */
  var DEAL_STEPS = ["open", "accepted", "delivered", "done"];
  var DEAL_LABEL = { open: "Waiting for a yes", accepted: "In progress", delivered: "Delivered, check it", done: "Done", declined: "Declined", cancelled: "Cancelled" };
  function dealActs(d) {
    var me = S.me.id, out = [];
    if (d.status === "open" && d.maker !== me) out.push(["accept", "Accept", ""], ["decline", "Decline", "ghost"]);
    if (d.status === "open" && d.maker === me) out.push(["cancel", "Cancel", "ghost"]);
    if (d.status === "accepted" && d.worker === me) out.push(["deliver", "Mark delivered", ""]);
    if (d.status === "accepted" && d.client === me) out.push(["done", "Confirm done", ""]);
    if (d.status === "delivered" && d.client === me) out.push(["done", "Confirm done", ""], ["redo", "Ask for changes", "ghost"]);
    if (d.status === "accepted") out.push(["cancel", "Cancel", "ghost"]);
    return out;
  }
  function dealCard(d) {
    var who = function (id) { return id === S.me.id ? "You" : firstName(person(id) || { name: "They" }); };
    var step = DEAL_STEPS.indexOf(d.status);
    var card = el("div", { class: "dlcard s-" + d.status });
    card.appendChild(el("div", { class: "dc-top" }, icn("deal"), el("span", { text: "Deal" }), el("b", { class: "dc-st", text: DEAL_LABEL[d.status] || d.status })));
    card.appendChild(el("p", { class: "dc-title", text: d.title }));
    card.appendChild(el("p", { class: "dc-meta", text: [euroShort(d.cents), d.due ? "ready by " + niceDate(d.due) : "", who(d.client) + " pay" + (d.client === S.me.id ? "" : "s") + " " + (d.worker === S.me.id ? "you" : who(d.worker))].filter(Boolean).join(" · ") }));
    if (step > -1) {
      var bar = el("ol", { class: "dc-steps" });
      ["Sent", "Accepted", "Delivered", "Done"].forEach(function (t, i) { bar.appendChild(el("li", { class: i <= step ? "on" : "", text: t })); });
      card.appendChild(bar);
    }
    var acts = dealActs(d);
    if (acts.length) {
      var a = el("div", { class: "dc-acts" });
      acts.forEach(function (x) {
        a.appendChild(el("button", { type: "button", class: "btn small " + x[2], text: x[1], onclick: function (ev) {
          ev.stopPropagation(); var b = ev.currentTarget; b.disabled = true;
          api("/api/deal/act", { id: d.id, act: x[0] }).then(function (r) {
            setStatus(r.status === "done" ? "Done. It now shows as proven work on " + (d.worker === S.me.id ? "your" : who(d.worker) + "'s") + " profile." : "Saved.");
            poll(true); load().catch(function () {});
          }, function (e) { b.disabled = false; fail(e); });
        } }));
      });
      card.appendChild(a);
    }
    return card;
  }
  function dealFor(m) { var ds = chat.deals || []; for (var i = 0; i < ds.length; i++) if (ds[i].msg === m.id) return ds[i]; return null; }
  function openDealBox(on) {
    $("dealbox").hidden = !on; $("deal-open").setAttribute("aria-expanded", on ? "true" : "false");
    if (on) { $("deal-title").value = ""; $("deal-price").value = ""; $("deal-due").value = ""; $("deal-due").min = S.today; if (!narrow()) $("deal-title").focus(); }
  }
  $("deal-open").addEventListener("click", function () { openDealBox($("dealbox").hidden); });
  $("deal-x").addEventListener("click", function () { openDealBox(false); });
  $("dealbox").addEventListener("submit", function (e) {
    e.preventDefault();
    var price = String($("deal-price").value || "").trim().replace(",", ".").replace(/[€\s]/g, "");
    if (price && !/^\d{1,7}(\.\d{1,2})?$/.test(price)) { setStatus("Write the price as a number, like 150."); return; }
    var role = document.querySelector('input[name="deal-role"]:checked');
    var btn = $("dealbox").querySelector("button[type=submit]"); btn.disabled = true;
    api("/api/deal", { room: chat.room.id, title: $("deal-title").value, cents: price ? Math.round(Number(price) * 100) : 0, due: $("deal-due").value || null, role: role ? role.value : "pay" })
      .then(function () { btn.disabled = false; openDealBox(false); setStatus("Deal sent. " + firstName(chat.room.who) + " can accept it in this chat."); poll(true); load().catch(function () {}); }, function (er) { btn.disabled = false; fail(er); });
  });
  function renderDeals() {
    var box = $("deals-box"), ds = (S.deals || []).filter(function (d) { return ["open", "accepted", "delivered"].indexOf(d.status) > -1; });
    box.textContent = ""; box.hidden = !ds.length;
    if (!ds.length) return;
    box.appendChild(el("h2", null, icn("deal"), "Your deals"));
    ds.forEach(function (d) {
      var other = person(d.client === S.me.id ? d.worker : d.client);
      var todo = dealActs(d).length && !(d.status === "open" && d.maker === S.me.id);
      box.appendChild(el("button", { type: "button", class: "drow" + (todo ? " todo" : ""), onclick: function () { if (other) openDM(other); } },
        other ? avatar(other, "sm") : null,
        el("span", { class: "drow-t" }, el("b", { text: d.title }), el("small", { text: [euroShort(d.cents), other ? "with " + firstName(other) : "", d.due ? "by " + niceDate(d.due) : ""].filter(Boolean).join(" · ") })),
        el("span", { class: "drow-st", text: todo ? "Your turn" : DEAL_LABEL[d.status] })));
    });
  }

  /* ---------- team goal ---------- */
  function renderGoal() {
    var box = $("tgoal"), m = chat.room && /^team:(\d+)$/.exec(chat.room.id), t = m ? team(Number(m[1])) : null;
    box.textContent = ""; box.hidden = !t || !t.mine;
    if (box.hidden) return;
    if (!t.goal) { box.appendChild(el("button", { type: "button", class: "tg-set", onclick: function () { editGoal(t); } }, icn("target"), el("span", { text: "Set one goal for the team, with a date" }))); return; }
    var bar = el("div", { class: "tg-bar" }, el("i")); bar.firstChild.style.width = (t.goalPct || 0) + "%";
    box.appendChild(el("div", { class: "tg-in" }, icn("target"),
      el("span", { class: "tg-t" }, el("b", { text: t.goal }), el("small", { text: (t.goalPct || 0) + "% done" + (t.goalDue ? " · by " + niceDate(t.goalDue) : "") })),
      el("button", { type: "button", class: "btn small ghost", text: "Update", onclick: function () { editGoal(t); } })));
    box.appendChild(bar);
  }
  function editGoal(t) {
    var g = el("input", { maxlength: "140", value: t.goal || "", placeholder: "Launch the shop", "aria-label": "Goal" });
    var d = el("input", { type: "date", value: t.goalDue || "", "aria-label": "Date" });
    var p = el("input", { type: "range", min: "0", max: "100", step: "5", value: String(t.goalPct || 0), "aria-label": "How far" });
    var pv = el("b", { text: (t.goalPct || 0) + "%" }); p.addEventListener("input", function () { pv.textContent = p.value + "%"; });
    var form = el("form", { class: "ms-form" },
      el("label", { class: "field" }, el("span", { class: "label", text: "The goal" }), g),
      el("label", { class: "field" }, el("span", { class: "label", text: "Done by" }), d),
      el("label", { class: "field" }, el("span", { class: "label" }, "How far", " ", pv), p),
      el("div", { class: "acts" }, el("button", { type: "submit", class: "btn small", text: "Save goal" })));
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      api("/api/team/goal", { id: t.id, goal: g.value, due: d.value || null, pct: Number(p.value) }).then(function () { closeMenu(); return load(); }).then(renderGoal, fail);
    });
    openMenu("Team goal", [], form);
  }

  /* ---------- the tour: how Room One works, one step at a time ---------- */
  var TOUR = [
    ["home", "Home is the room", "Everyone posts here. See what needs doing, who can do what, and what got done."],
    ["pen", "Post in seconds", "Tap Post. Pick Needs doing, Can do, Mission or Done, and write it like a message."],
    ["bolt", "Be first: I'm on it", "See a job you can do? Tap I'm on it. The poster gets a message from you right away."],
    ["gift", "Missions", "Post a mission with a reward, like €100 for an intro or a client. Whoever does it gets it."],
    ["deal", "Your cash, top right", "See what you earned today and in total. Tap it to send your money to your bank."],
    ["spark", "Your matches", "Every day People shows three members who fit what you look for and what you can do."],
    ["search", "Find anyone, fast", "Search a skill. Turn on I'm available for work and people see your green dot."],
    ["deal", "Make a deal", "In a chat, tap € to set the work, the price and the date. Accept, deliver, confirm. Clear for both."],
    ["check", "Proven work", "Every finished deal shows on your profile. That's how people see you deliver."],
    ["target", "Teams with one goal", "Start a team, set one goal and a date, and move the bar together."],
    ["bell", "Never miss a job", "Turn on push in Profile. Messages, job alerts and team news land on your lock screen."],
    ["shield", "You're in control", "Tap ··· on a post or a profile to report or block. Blocked people can't reach you."]
  ];
  var tourAt = 0;
  function openTour(at) { tourAt = at || 0; drawTour(); $("tour").hidden = false; document.body.classList.add("touring"); }
  function closeTour() { $("tour").hidden = true; document.body.classList.remove("touring"); try { localStorage.setItem("ro_tour", "1"); } catch (e) { /* ignore */ } }
  function drawTour() {
    var box = $("tour"), s = TOUR[tourAt], last = tourAt === TOUR.length - 1;
    box.textContent = "";
    var dots = el("div", { class: "tr-dots", "aria-hidden": "true" });
    TOUR.forEach(function (x, i) { dots.appendChild(el("i", { class: i === tourAt ? "on" : "" })); });
    var card = el("div", { class: "tr-card" },
      el("button", { type: "button", class: "tr-skip", text: last ? "" : "Skip", hidden: last ? "" : null, onclick: closeTour }),
      el("div", { class: "tr-ic" }, icn(s[0])),
      el("small", { class: "tr-n", text: (tourAt + 1) + " of " + TOUR.length }),
      el("h2", { id: "tour-t", text: s[1] }),
      el("p", { text: s[2] }),
      dots,
      el("div", { class: "tr-acts" },
        tourAt > 0 ? el("button", { type: "button", class: "btn ghost", text: "Back", onclick: function () { tourAt--; drawTour(); } }) : el("span"),
        el("button", { type: "button", class: "btn", text: last ? "Let's go" : "Next", onclick: function () { if (last) closeTour(); else { tourAt++; drawTour(); } } })));
    box.appendChild(card);
    var go2 = card.querySelector(".tr-acts .btn:not(.ghost)"); if (go2) go2.focus();
  }
  $("tour").addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeTour();
    if (e.key === "ArrowRight" && tourAt < TOUR.length - 1) { tourAt++; drawTour(); }
    if (e.key === "ArrowLeft" && tourAt > 0) { tourAt--; drawTour(); }
  });
  var tourChecked = false;
  function maybeTour() {
    if (tourChecked || !S || !S.me.onboarded || preview) return;
    tourChecked = true;
    var done = false; try { done = localStorage.getItem("ro_tour") === "1" || localStorage.getItem("ro_how") === "1"; } catch (e) { done = true; }
    if (!done) setTimeout(function () { openTour(0); }, 600);
  }

  /* ---------- feed filter ---------- */
  var feedFilter = "";
  $("ffilter").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    feedFilter = b.getAttribute("data-f");
    var all = $("ffilter").querySelectorAll("button");
    for (var i = 0; i < all.length; i++) all[i].setAttribute("aria-pressed", all[i] === b ? "true" : "false");
    renderFeed(true);
  });


  /* ---------- cash: top right, and out to your bank ---------- */
  function eur(c) { return "€" + (c / 100).toLocaleString(undefined, { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }); }
  function renderCash() {
    var c = S.me.cash; if (!c) { $("cash").hidden = true; return; }
    $("cash").hidden = false;
    $("cash-total").textContent = eur(c.total);
    $("cash-day").textContent = (c.today ? "+" : "") + eur(c.today) + " today";
    $("cash").classList.toggle("up", c.today > 0);
  }
  function openCash() {
    var c = S.me.cash, body = el("div", { class: "cash-sheet" });
    body.appendChild(el("div", { class: "cs-big" }, el("small", { text: "Ready to take out" }), el("b", { text: eur(c.left) })));
    body.appendChild(el("div", { class: "cs-row" },
      el("div", null, el("small", { text: "Today" }), el("b", { text: eur(c.today) })),
      el("div", null, el("small", { text: "In total" }), el("b", { text: eur(c.total) })),
      el("div", null, el("small", { text: "Paid to you" }), el("b", { text: eur(c.paid) }))));
    if (c.asked) body.appendChild(el("p", { class: "cs-note" }, icn("check"), eur(c.asked) + " is on its way to " + (c.iban || "your bank") + "."));
    var acts = el("div", { class: "cs-acts" });
    if (c.left >= c.min) {
      acts.appendChild(el("button", { type: "button", class: "btn big", text: "Send " + eur(c.left) + " to my bank", onclick: function () { cashForm(c); } }));
    } else {
      body.appendChild(el("p", { class: "note", text: "Your money comes from the affiliate job: you get a share of every payment from people who join through your link. From " + eur(c.min) + " you send it to your bank." }));
    }
    acts.appendChild(el("button", { type: "button", class: "btn ghost", text: "Earn more with my link", onclick: function () { closeMenu(); setSpace("home"); go("affiliate"); } }));
    body.appendChild(acts);
    openMenu("Your cash", [], body);
  }
  function cashForm(c) {
    var nm = el("input", { maxlength: "80", value: c.name || S.me.name, autocomplete: "name", "aria-label": "Name on the account" });
    var ib = el("input", { maxlength: "42", value: "", placeholder: c.iban ? "Keep " + c.iban : "NL00 BANK 0123 4567 89", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", "aria-label": "IBAN" });
    var go2 = el("button", { type: "submit", class: "btn big", text: "Send " + eur(c.left) });
    var form = el("form", { class: "ms-form" },
      el("label", { class: "field" }, el("span", { class: "label", text: "Name on the account" }), nm),
      el("label", { class: "field" }, el("span", { class: "label", text: c.iban ? "IBAN (leave empty to use " + c.iban + ")" : "IBAN" }), ib),
      el("p", { class: "note", text: "We transfer " + eur(c.left) + " to this account. You get a message when it is sent." }),
      go2);
    form.addEventListener("submit", function (e) {
      e.preventDefault(); go2.disabled = true;
      api("/api/cashout", { name: nm.value, iban: ib.value || null }).then(function (r) {
        closeMenu(); setStatus(eur(r.cents) + " is on its way to " + r.iban + ".");
        return load();
      }, function (er) { go2.disabled = false; fail(er); });
    });
    openMenu("Send to your bank", [], form);
  }
  $("cash").addEventListener("click", openCash);

  /* ---------- the dashboard on Home ---------- */
  function renderDash() {
    var box = $("hdash"); if (!box || !S) return;
    box.textContent = "";
    var c = S.me.cash || { total: 0, today: 0 };
    var turn = (S.deals || []).filter(function (d) { return ["open", "accepted", "delivered"].indexOf(d.status) > -1 && dealActs(d).length && !(d.status === "open" && d.maker === S.me.id); }).length;
    var live = (S.deals || []).filter(function (d) { return ["open", "accepted", "delivered"].indexOf(d.status) > -1; }).length;
    var mis = (chat.room && chat.room.id === "roomone" ? chat.msgs : []).filter(function (m) { return m.tag === "Bounty" && m.member !== S.me.id && Date.now() - m.ts < 14 * 86400000; }).length;
    var mt = (S.me.seeking || S.me.offering) ? matchesToday().length : 0;
    function tile(ic, label, big, small, fn, hot) {
      box.appendChild(el("button", { type: "button", class: "ht" + (hot ? " hot" : ""), onclick: fn }, el("span", { class: "ht-l" }, icn(ic), label), el("b", { text: big }), el("small", { text: small })));
    }
    tile("deal", "Cash", eur(c.total), (c.today ? "+" : "") + eur(c.today) + " today", openCash, c.today > 0);
    tile("check", "Deals", String(live), turn ? turn + " waiting on you" : "running now", function () { setSpace("home"); go("training"); }, turn > 0);
    tile("gift", "Missions", String(mis), "open for you", function () { feedFilter = "bounty"; var all = $("ffilter").querySelectorAll("button"); for (var i = 0; i < all.length; i++) all[i].setAttribute("aria-pressed", all[i].getAttribute("data-f") === "bounty" ? "true" : "false"); renderFeed(true); }, false);
    tile("spark", "Matches", String(mt), "new today", function () { setSpace("home"); go("direct"); }, false);
  }

  /* ---------- activity: everything that happened for you, in one list ---------- */
  var ACT_ICON = { onit: "bolt", deal: "deal", dealdone: "check", follow: "user", team: "target", paid: "deal", money: "deal", closed: "check" };
  function renderBell() {
    var n = (S && S.me.actNew) || 0;
    $("bell-n").hidden = !n; $("bell-n").textContent = n > 9 ? "9+" : String(n);
    $("bell").setAttribute("aria-label", n ? "Activity, " + n + " new" : "Activity");
  }
  function followLink(link) {
    closeMenu();
    if (!link) return;
    if (link === "cash") return openCash();
    var x;
    if (link.indexOf("dm/") === 0 && (x = person(Number(link.slice(3))))) return openDM(x);
    if (link.indexOf("u/") === 0) return openProfile(link.slice(2));
    if (link.indexOf("r/") === 0) { setSpace("home"); return openHomeRoom(link.slice(2)); }
    if (link.indexOf("go/") === 0 && PAGES[link.slice(3)]) { setSpace("home"); return go(link.slice(3)); }
  }
  function openActivity() {
    var body = el("div", { class: "act-list" }, el("p", { class: "note", text: "Loading…" }));
    openMenu("Activity", [], body);
    api("/api/activity").then(function (j) {
      body.textContent = "";
      if (!j.items.length) { body.appendChild(el("div", { class: "act-empty" }, icn("bell"), el("b", { text: "Nothing yet" }), el("p", { text: "When someone jumps on your post, sends a deal, follows you or you earn money, you see it here." }))); }
      var lastDay = "";
      j.items.forEach(function (it) {
        var d = dayLabel(it.ts);
        if (d !== lastDay) { body.appendChild(el("div", { class: "act-day", text: d })); lastDay = d; }
        var who = it.actor ? person(it.actor) : null;
        body.appendChild(el("button", { type: "button", class: "act-row k-" + it.kind + (it.ts > j.seen ? " new" : ""), onclick: function () { followLink(it.link); } },
          who ? avatar(who, "sm") : el("span", { class: "act-ic" }, icn(ACT_ICON[it.kind] || "bell")),
          el("span", { class: "act-t" }, el("span", { text: it.text }), el("small", { text: ago(it.ts) }))));
      });
      if (S.me.actNew) api("/api/activity/seen", {}).then(function () { S.me.actNew = 0; renderBell(); saveCache(); }, function () {});
    }, function (e) { body.textContent = ""; body.appendChild(el("p", { class: "note", text: (e && e.message) || "Could not load. Try again." })); });
  }
  $("bell").addEventListener("click", openActivity);
  function renderAll() {
    var me = S.me;
    renderOnboard(); renderPush(); renderDeals(); renderCash(); renderBell(); renderDash(); maybeTour();
    if (chat.room && /^team:/.test(chat.room.id)) renderGoal();
    renderNet();
    if (firstVisit) { firstVisit = false; for (var k in S.latest) seen[k] = S.latest[k]; saveSeen(); }
    renderProgram(); renderTasks(); renderTrackers(); renderTraining(); renderTasksAdmin(); renderAccount(); renderTeams(); renderDirect(); renderMembers();
    fillAv($("me-av"), meAsPerson());
    $("me-name").textContent = me.name;
    $("me-level").textContent = me.username ? "@" + me.username : (me.admin ? "Owner" : LEVEL[me.level]);
    $("me-billing").hidden = !me.sub;
    var locks = document.querySelectorAll("#pane-home .ch[data-min]"), i;
    for (i = 0; i < locks.length; i++) {
      var shut = rank() < Number(locks[i].getAttribute("data-min"));
      locks[i].classList.toggle("locked", shut);
      locks[i].querySelector("small").hidden = !shut;
    }
    $("nav-room").hidden = rank() < 1;
    var nr = $("nav-top");
    if (nr) nr.hidden = rank() < 2;
    else if (rank() >= 2) { location.reload(); return; } // invited while the page was open: fetch the page that has the new room
    $("rail-dm").hidden = rank() < 1; $("bar-dm").hidden = rank() < 1;
    var adm = document.querySelectorAll("[data-admin]");
    for (i = 0; i < adm.length; i++) adm[i].hidden = !owner();
    $("preview-bar").hidden = !(me.admin && preview);
    if (chat.locked && current.indexOf("room:") === 0 && ROOMS[current.slice(5)] && rank() >= ROOMS[current.slice(5)].min) openHomeRoom(current.slice(5));
    var g = spaceTeam();
    if (space.indexOf("g:") === 0 && (!g || !g.mine)) go(rank() >= 1 ? "teams" : "program");
    else if (g) { $("side-head").textContent = g.name; $("group-about").textContent = groupLine(g); }
    renderUnread();
    if (!$("people").hidden) renderPeople();
  }
  var lastLoad = 0;
  /* The last state and feed stay on this phone, so the app opens at once; fresh data follows a moment later. */
  var CK = "ro_cache1";
  function saveCache() {
    try { localStorage.setItem(CK, JSON.stringify({ at: Date.now(), S: S, feed: chat.room && chat.room.id === "roomone" ? chat.msgs.slice(-60) : (readCache() || {}).feed || [], onit: chat.onit || {} })); } catch (e) { /* full or blocked */ }
  }
  function readCache() { try { var c = JSON.parse(localStorage.getItem(CK) || "null"); return c && c.S && c.S.me && Date.now() - c.at < 14 * 86400000 ? c : null; } catch (e) { return null; } }
  function dropCache() { try { localStorage.removeItem(CK); } catch (e) { /* ignore */ } }
  document.addEventListener("submit", function (e) { if (e.target && e.target.getAttribute("action") === "/logout") dropCache(); }, true);
  function load() {
    lastLoad = Date.now();
    return api("/api/state").then(function (j) {
      var cached = readCache();
      if (cached && cached.S.me.id !== j.me.id) dropCache();
      S = j;
      if (j.levels && j.levels.length) LEVEL = j.levels;
      for (var k in j.rooms || {}) ROOMS[k] = j.rooms[k];
      renderAll();
      saveCache();
    });
  }

  function ready() { var sp = $("splash"); if (sp) sp.classList.add("gone"); }
  var veryFirst = firstVisit, fromCache = false;
  (function () {
    // Open right away from what this phone knows, when you land on Home.
    var c = readCache(), h = (location.hash || "").slice(1);
    if (!c || (h && h !== "r/roomone") || preview) return;
    try {
      S = c.S;
      if (S.levels && S.levels.length) LEVEL = S.levels;
      for (var k in S.rooms || {}) ROOMS[k] = S.rooms[k];
      renderAll(); ready(); fromCache = true;
      openHomeRoom("roomone");
      if (chat.room && chat.room.id === "roomone" && !chat.msgs.length && c.feed.length) { chat.msgs = c.feed; chat.onit = c.onit || {}; chat.last = 0; renderMsgs(true); }
    } catch (e) { fromCache = false; }
  })();
  load().then(function () {
    setStatus("");
    ready();
    var h = "", x;
    try { h = decodeURIComponent((location.hash || "").slice(1)); } catch (e) { h = ""; }
    if (h.indexOf("r/") === 0 && ROOMS[h.slice(2)]) openHomeRoom(h.slice(2));
    else if (h.indexOf("dm/") === 0 && (x = person(Number(h.slice(3)))) && !x.self) openDM(x);
    else if (h.indexOf("u/") === 0 && h.length > 2) openProfile(h.slice(2));
    else if (h.indexOf("g/") === 0 && (x = team(Number(h.slice(2)))) && x.mine) openGroup(x);
    else if (h.indexOf("go/") === 0 && PAGES[h.slice(3)] && h !== "go/lesson" && ((h !== "go/members" && h !== "go/tasksadmin") || S.me.admin)) go(h.slice(3));
    else if (!(fromCache && chat.room && chat.room.id === "roomone")) openHomeRoom("roomone"); // the app always opens on the chat; only a link from a mail goes elsewhere
  }, function (e) { ready(); fail(e); });
  setInterval(function () { if (!document.hidden) load().catch(function () {}); }, 20000);
})();
