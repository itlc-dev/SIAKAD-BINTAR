/* Interaksi prototipe: menu ponsel, submenu Program, filter fasilitas. Tanpa pustaka. */
(function () {
  var header = document.querySelector('.header');
  var menuBtn = document.querySelector('.menu-btn');
  if (header && menuBtn) {
    menuBtn.addEventListener('click', function () {
      var terbuka = header.classList.toggle('terbuka');
      menuBtn.setAttribute('aria-expanded', String(terbuka));
    });
  }

  var subTombol = document.querySelector('.nav-sub-tombol');
  if (subTombol) {
    var item = subTombol.parentElement;
    var set = function (buka) {
      item.classList.toggle('buka', buka);
      subTombol.setAttribute('aria-expanded', String(buka));
    };
    subTombol.addEventListener('click', function () { set(!item.classList.contains('buka')); });
    // Desktop: buka saat kursor di atas, tutup saat keluar.
    var desktop = window.matchMedia('(min-width: 992px)');
    item.addEventListener('mouseenter', function () { if (desktop.matches) set(true); });
    item.addEventListener('mouseleave', function () { if (desktop.matches) set(false); });
    item.addEventListener('focusout', function (e) { if (desktop.matches && !item.contains(e.relatedTarget)) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { set(false); subTombol.focus(); } });
  }

  var filter = document.querySelector('.filter');
  if (filter) {
    var kartu = document.querySelectorAll('.fasilitas-kartu');
    filter.addEventListener('click', function (e) {
      var tombol = e.target.closest('button');
      if (!tombol) return;
      var kode = tombol.dataset.filter;
      filter.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === tombol)); });
      kartu.forEach(function (k) {
        var cocok = kode === 'semua' || k.dataset.jenjang.split(' ').indexOf(kode) !== -1;
        k.hidden = !cocok;
      });
    });
  }
})();
