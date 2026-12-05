/* Google sign-in on the web: hands the result in the URL fragment back to the Ekigo window that opened this popup. */
(function () {
  var params = {};
  new URLSearchParams(location.hash.slice(1)).forEach(function (v, k) { params[k] = v; });
  history.replaceState(null, '', location.pathname); // don't leave the token in the address bar or history
  if (window.opener && !window.opener.closed) window.opener.postMessage({ type: 'ekigo-oauth', params: params }, location.origin);
  window.close();
  document.getElementById('msg').textContent = 'You can close this window.';
})();
