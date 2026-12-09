/* The one line under the app name in the home header. Change it here, or set it to '' for no line at all.
 * Other options Nick floated: 'Watts in, dollars out.' / 'What your lab costs to keep running.' / 'Add your gear. See the bill.' */
window.HOMELAB_TAGLINE = 'Track what your gear costs to run.';
(function () {
  var el = document.currentScript && document.currentScript.previousElementSibling;
  if (el && el.querySelector) {
    var tag = el.querySelector('.home-tag');
    if (tag) tag.textContent = window.HOMELAB_TAGLINE || '';
  }
})();
