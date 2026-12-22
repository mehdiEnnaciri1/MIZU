/* MIZU — animations d'apparition partagées (pages Technologie, Showroom, Contact, Projets, Catalogue, Produit, Sélection, Recherche).
   Même style que la page Maison : fondu + légère montée, une seule fois ; zoom lent des grandes images d'en-tête ; cartes décalées au premier affichage.
   transform et opacity uniquement. Les règles CSS sont dans mizu-mobile.css (préfixe .mza). Rien n'est masqué tant que ce script n'a pas posé
   la classe .mza sur <html> : si le script échoue, ou avec « moins d'animations », tout reste visible.
   Les éléments à animer sont désignés ici par sélecteurs (aucune modification du balisage des pages). Formulaires et saisie : jamais animés. */
(function () {
  'use strict';
  try {
    if (!('IntersectionObserver' in window) || !('MutationObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var m = /MIZU(?:%20| )([A-Za-z]+)\.dc/.exec(location.pathname);
    var CFG = {
      Technologie: {
        kb: ['.m-thero img'],
        head: ['.m-thero .m-hero-in > p:first-child', '.m-thero .m-hero-in > h1', '.m-thero .m-hero-in > p:last-child'],
        rise: ['.m-tblock', '.m-equip > div', '.m-vsec > div', '.m-callsec > div'],
        stag: ['.m-equip .m-cards']
      },
      Showroom: { kb: ['.m-hero2 img'], head: ['.m-hero2-in h1', '.m-hero2-in span'], rise: ['.m-addr-in'] }, // le formulaire de rendez-vous n'est pas animé
      Contact: { kb: ['.m-chero img'], head: ['.m-chero-in > span', '.m-chero-in > h1', '.m-chero-in > div'], rise: ['.m-coord-grid', '.m-direct > div'] }, // formulaire exclu
      Projets: { kb: ['.m-hero2 img'], head: ['.m-hero2-in h1', '.m-hero2-in span'], rise: ['.m-projin', '.m-callsec > div'] },
      Catalogue: { head: ['section[data-screen-label="En-tête catalogue"] .m-band > *'], stag: ['.m-list .m-cards'] }, // liste : premier affichage seulement
      Recherche: { kb: ['.m-sband > img'], head: ['.m-sband-in > h1', '.m-sband-in > .m-sugg'], stag: ['.m-sres .m-cards'] }, // le champ de saisie n'est pas animé
      Selection: { kb: ['section[data-screen-label="En-tête sélection"] > img'], head: ['section[data-screen-label="En-tête sélection"] .m-band > *'] }, // en-tête seulement
      Produit: { fade: ['.m-gal-main', '.m-thumbs', '.m-pinfo'], rise: ['.m-recsec > div'] }
    }[m && m[1]];
    if (!CFG) return;
    var de = document.documentElement;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target); show(e.target);
      });
    }, { threshold: 0, rootMargin: '0px 0px -6% 0px' });
    function show(el) {
      if (el.hasAttribute('data-mza-stag')) {
        var k = el.children;
        for (var i = 0; i < k.length && i < 9; i++) k[i].style.setProperty('--mzad', (i * 70) + 'ms');
        void el.offsetWidth; // l'état de départ est appliqué avant la transition
        requestAnimationFrame(function () { el.setAttribute('data-mza-stag', 'go'); });
        setTimeout(function () { el.setAttribute('data-mza-stag', 'done'); }, 2200); // ensuite plus aucune règle : filtres, défilement infini et virtualisation ne réaniment rien
      } else el.classList.add('mza-in');
    }
    function each(list, fn) {
      (list || []).forEach(function (sel) {
        var els = document.querySelectorAll(sel + ':not([data-mzs])');
        for (var i = 0; i < els.length; i++) { els[i].setAttribute('data-mzs', '1'); if (!raw(els[i])) fn(els[i], i); }
      });
    }
    function raw(el) { return !!(el.closest && el.closest('x-dc')); } // le gabarit brut (masqué par support.js) n'est pas animé : seul le rendu l'est
    var vh = function () { return window.innerHeight || 800; };
    function apply() {
      each(CFG.kb, function (el) { el.classList.add('mza-kb'); });
      var n = 0;
      (CFG.head || []).forEach(function (sel) {
        var els = document.querySelectorAll(sel + ':not([data-mzs])');
        for (var i = 0; i < els.length; i++) { els[i].setAttribute('data-mzs', '1'); if (raw(els[i])) continue; els[i].style.setProperty('--mzad', (150 + n * 150) + 'ms'); els[i].classList.add('mza-h'); n++; }
      });
      each(CFG.fade, function (el) { el.classList.add('mza-f'); });
      each(CFG.rise, function (el) {
        el.setAttribute('data-mza', 'rise');
        if (el.getBoundingClientRect().top < vh() * 0.94) el.classList.add('mza-in'); else io.observe(el);
      });
      each(CFG.stag, function (el) {
        if (!el.children.length) { el.removeAttribute('data-mzs'); return; } // la liste arrive plus tard (données) : on réessaie
        el.setAttribute('data-mza-stag', 'wait');
        var go = function () { if (el.getAttribute('data-mza-stag') === 'wait') show(el); };
        if (el.getBoundingClientRect().top < vh() * 0.94) show(el); else { io.observe(el); setTimeout(go, 2500); }
      });
    }
    de.classList.add('mza');
    var mo = new MutationObserver(function () { try { apply(); } catch (e) { de.classList.remove('mza'); } });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    apply();
  } catch (e) { try { document.documentElement.classList.remove('mza'); } catch (x) {} }
})();
