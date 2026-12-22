/* The opening of the sales page: plays once per visit, a tap or a key skips it. */
(function () {
  var o = document.getElementById("opening"), root = document.documentElement;
  if (!o) return;
  var seen = false;
  try { seen = sessionStorage.getItem("ro_open") === "1"; sessionStorage.setItem("ro_open", "1"); } catch (e) { /* private mode: just play */ }
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (seen || calm) { o.remove(); root.classList.add("op-done"); return; }
  root.classList.add("op-on");
  function end() {
    if (!o.parentNode) return;
    root.classList.remove("op-on"); root.classList.add("op-done");
    o.classList.add("out");
    setTimeout(function () { if (o.parentNode) o.remove(); }, 900);
    removeEventListener("keydown", end); o.removeEventListener("click", end);
  }
  o.addEventListener("click", end); addEventListener("keydown", end);
  setTimeout(end, 6400);
})();
