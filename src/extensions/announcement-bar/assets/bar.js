/**
 * Announcement Bar Manager — Storefront Script (Jordan / Dev B)
 *
 * Performance-first design:
 * - Minimal DOM manipulation (single container, innerHTML for batch insert)
 * - requestAnimationFrame for paint scheduling
 * - LocalStorage caching with TTL to avoid network requests on repeat visits
 * - Fetch with AbortController for timeout protection
 * - < 3KB minified, zero dependencies
 */
(function () {
  "use strict";

  var CACHE_KEY = "abm_bars";
  var CACHE_TTL = 60000; // 60 seconds
  var FETCH_TIMEOUT = 5000; // 5 seconds
  var API_BASE = "{{APP_URL}}"; // Replaced at build/config time

  /**
   * Get shop domain from Shopify global or meta tag.
   */
  function getShopDomain() {
    if (window.Shopify && window.Shopify.shop) {
      return window.Shopify.shop;
    }
    var meta = document.querySelector('meta[name="shopify-shop-domain"]');
    return meta ? meta.getAttribute("content") : null;
  }

  /**
   * Read bars from localStorage cache if not expired.
   */
  function getCachedBars() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var cached = JSON.parse(raw);
      if (Date.now() - cached.ts > CACHE_TTL) {
        localStorage.removeItem(CACHE_KEY);
        return null;
      }
      return cached.bars;
    } catch (e) {
      return null;
    }
  }

  /**
   * Save bars to localStorage with timestamp.
   */
  function setCachedBars(bars) {
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ bars: bars, ts: Date.now() })
      );
    } catch (e) {
      // localStorage full or disabled — fail silently
    }
  }

  /**
   * Fetch bars from API with timeout.
   */
  function fetchBars(shop, callback) {
    var controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    var timeoutId = setTimeout(function () {
      if (controller) controller.abort();
      callback([]);
    }, FETCH_TIMEOUT);

    var opts = {};
    if (controller) opts.signal = controller.signal;

    fetch(API_BASE + "/api/storefront-script?shop=" + encodeURIComponent(shop), opts)
      .then(function (res) {
        clearTimeout(timeoutId);
        if (!res.ok) return { bars: [] };
        return res.json();
      })
      .then(function (data) {
        var bars = data.bars || [];
        setCachedBars(bars);
        callback(bars);
      })
      .catch(function () {
        clearTimeout(timeoutId);
        callback([]);
      });
  }

  /**
   * Render bars into the DOM using requestAnimationFrame.
   * Builds all HTML in a string first, then does a single DOM insert.
   */
  function renderBars(bars) {
    if (!bars || bars.length === 0) return;

    requestAnimationFrame(function () {
      var topBars = [];
      var bottomBars = [];

      for (var i = 0; i < bars.length; i++) {
        var bar = bars[i];
        var html = buildBarHTML(bar);
        if (bar.p === "bottom") {
          bottomBars.push(html);
        } else {
          topBars.push(html);
        }
      }

      if (topBars.length > 0) {
        var topContainer = document.createElement("div");
        topContainer.id = "abm-top";
        topContainer.setAttribute("role", "complementary");
        topContainer.setAttribute("aria-label", "Announcements");
        topContainer.innerHTML = topBars.join("");
        if (topBars.some(function (_, idx) { return bars[idx] && bars[idx].s; })) {
          topContainer.style.cssText =
            "position:sticky;top:0;z-index:9999;";
        }
        document.body.insertBefore(topContainer, document.body.firstChild);
      }

      if (bottomBars.length > 0) {
        var bottomContainer = document.createElement("div");
        bottomContainer.id = "abm-bottom";
        bottomContainer.setAttribute("role", "complementary");
        bottomContainer.setAttribute("aria-label", "Announcements");
        bottomContainer.innerHTML = bottomBars.join("");
        bottomContainer.style.cssText =
          "position:fixed;bottom:0;left:0;right:0;z-index:9999;";
        document.body.appendChild(bottomContainer);
      }
    });
  }

  /**
   * Build HTML for a single bar. Escapes text to prevent XSS.
   */
  function buildBarHTML(bar) {
    var text = escapeHTML(bar.t || "");
    var bg = escapeAttr(bar.bg || "#000");
    var tc = escapeAttr(bar.tc || "#fff");
    var linkHtml = "";

    if (bar.lu && bar.lt) {
      linkHtml =
        ' <a href="' +
        escapeAttr(bar.lu) +
        '" style="color:' +
        tc +
        ";text-decoration:underline;font-weight:600;margin-left:8px" +
        '" target="_blank" rel="noopener">' +
        escapeHTML(bar.lt) +
        "</a>";
    }

    return (
      '<div class="abm-bar" data-bar-id="' +
      escapeAttr(bar.id || "") +
      '" style="background:' +
      bg +
      ";color:" +
      tc +
      ";padding:10px 16px;text-align:center;font-size:14px;line-height:1.4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" +
      '">' +
      '<span class="abm-text">' +
      text +
      "</span>" +
      linkHtml +
      '<button class="abm-close" aria-label="Dismiss announcement" style="position:absolute;right:12px;top:50%;transform:translateY(-50%);background:none;border:none;color:' +
      tc +
      ';cursor:pointer;font-size:18px;padding:4px;line-height:1">&times;</button>' +
      "</div>"
    );
  }

  function escapeHTML(str) {
    var div = document.createElement("div");
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
  }

  function escapeAttr(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  /**
   * Dismiss a bar and remember it in sessionStorage.
   */
  function dismissBar(target) {
    var bar = target.closest(".abm-bar");
    if (bar) {
      bar.style.display = "none";
      try {
        var id = bar.getAttribute("data-bar-id");
        if (id) {
          var dismissed = JSON.parse(
            sessionStorage.getItem("abm_dismissed") || "[]"
          );
          dismissed.push(id);
          sessionStorage.setItem("abm_dismissed", JSON.stringify(dismissed));
        }
      } catch (e) {
        // Ignore storage errors
      }
    }
  }

  /**
   * Attach close button handlers via event delegation (click + keyboard).
   */
  function attachCloseHandlers() {
    document.addEventListener("click", function (e) {
      var target = e.target;
      if (target.classList && target.classList.contains("abm-close")) {
        dismissBar(target);
      }
    });
    document.addEventListener("keydown", function (e) {
      var target = e.target;
      if (
        target.classList &&
        target.classList.contains("abm-close") &&
        (e.key === "Enter" || e.key === " ")
      ) {
        e.preventDefault();
        dismissBar(target);
      }
    });
  }

  /**
   * Filter out bars that were dismissed this session.
   */
  function filterDismissed(bars) {
    try {
      var dismissed = JSON.parse(
        sessionStorage.getItem("abm_dismissed") || "[]"
      );
      if (dismissed.length === 0) return bars;
      return bars.filter(function (bar) {
        return dismissed.indexOf(bar.id) === -1;
      });
    } catch (e) {
      return bars;
    }
  }

  /**
   * Main entry point.
   */
  function init() {
    var shop = getShopDomain();
    if (!shop) return;

    attachCloseHandlers();

    // Try cache first for instant render
    var cached = getCachedBars();
    if (cached) {
      renderBars(filterDismissed(cached));
      // Refresh in background for next pageview
      fetchBars(shop, function () {});
      return;
    }

    // No cache — fetch and render
    fetchBars(shop, function (bars) {
      renderBars(filterDismissed(bars));
    });
  }

  // Run after DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
