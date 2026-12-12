/* The live count on the sales page: asks every 15 seconds how many members are inside, and counts up to it. */
(function () {
  var els = document.querySelectorAll("[data-live]");
  if (!els.length) return;
  var now = parseInt(String(els[0].textContent).replace(/\D/g, ""), 10) || 0;
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function show(n) {
    var t = n.toLocaleString("en-GB");
    for (var i = 0; i < els.length; i++) {
      els[i].textContent = t;
      var w = els[i].nextElementSibling;
      if (w) w.textContent = (n === 1 ? "winner who is" : "winners who are") + " in Room One now";
    }
  }
  function to(n) {
    if (n === now) return;
    if (calm || n < now) { now = n; show(n); return; }
    var from = now, start = performance.now(), dur = Math.min(1600, 300 + (n - from) * 60);
    now = n;
    for (var i = 0; i < els.length; i++) { els[i].parentNode.classList.remove("bump"); void els[i].offsetWidth; els[i].parentNode.classList.add("bump"); }
    (function step(t) {
      var k = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - k, 3);
      show(Math.round(from + (n - from) * e));
      if (k < 1) requestAnimationFrame(step);
    })(start);
  }
  function ask() {
    fetch("/api/live", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && typeof j.n === "number") to(j.n); }).catch(function () {});
  }
  setInterval(function () { if (!document.hidden) ask(); }, 15000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) ask(); });
})();
