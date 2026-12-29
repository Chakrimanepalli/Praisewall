/* Praisewall embed: <div data-praisewall="your-link"></div><script src="https://YOUR-DOMAIN/embed.js" async></script> */
(function () {
  var origin = (document.currentScript && new URL(document.currentScript.src).origin) || '';
  function mount(el) {
    if (el.dataset.pwMounted) return; el.dataset.pwMounted = '1';
    var slug = el.getAttribute('data-praisewall');
    var f = document.createElement('iframe');
    f.src = origin + '/w/' + encodeURIComponent(slug) + '?embed=1' + (el.getAttribute('data-layout') === 'carousel' ? '&layout=carousel' : '');
    f.title = 'Customer testimonials'; f.loading = 'lazy';
    f.style.cssText = 'width:100%;border:0;min-height:300px;display:block;background:transparent';
    el.appendChild(f);
    window.addEventListener('message', function (e) {
      if (e.origin === origin && e.data && e.data.praisewall === slug && e.data.h) f.style.height = e.data.h + 'px';
    });
  }
  document.querySelectorAll('[data-praisewall]').forEach(mount);
})();
