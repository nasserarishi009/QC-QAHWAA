/*
 * جسر التطبيق الأصلي مع الخادم.
 * التطبيق الأصلي مكتوب ليعمل داخل Claude ويستخدم window.claude.use(...)
 * هنا نوفّر نفس الواجهة لكن فوق خادم Next.js و Supabase:
 *   db        قاعدة البيانات المشتركة (مزامنة كل بضع ثوانٍ)
 *   user      هوية المستخدم وكونه المدرب (المالك)
 *   sample    مساعد القهوة (عبر /api/ai، المفتاح في الخادم)
 *   downloads تنزيل ملفات PDF و Excel
 *   assets    رفع الصور إلى التخزين
 * لا يحتوي هذا الملف أي مفتاح سري.
 */
(function () {
  "use strict";
  var ME = window.__QC_ME || {};
  var POLL_MS = 4000;

  // ---------- قاعدة البيانات ----------
  var store = {}; // col -> Map(id -> data)
  var listeners = {}; // col -> [fn]
  var loaded = false;
  var cursor = null;
  var scope = null;
  var syncing = false;
  var wantFull = false; // طلب تحميل كامل وصل أثناء مزامنة جارية

  function colMap(col) {
    return store[col] || (store[col] = new Map());
  }
  function snapshot(col) {
    var docs = [];
    colMap(col).forEach(function (data, id) {
      docs.push({
        id: id,
        data: function () {
          return JSON.parse(JSON.stringify(data));
        },
      });
    });
    return { docs: docs };
  }
  function emit(col) {
    (listeners[col] || []).forEach(function (fn) {
      try {
        fn(snapshot(col));
      } catch (e) {
        console.error(e);
      }
    });
  }
  function emitAll() {
    Object.keys(listeners).forEach(emit);
  }

  function sync(full) {
    if (syncing) {
      if (full) wantFull = true;
      return Promise.resolve();
    }
    if (wantFull) {
      full = true;
      wantFull = false;
    }
    syncing = true;
    var url = "/api/data/sync" + (!full && cursor ? "?since=" + encodeURIComponent(cursor) : "");
    return fetch(url, { credentials: "same-origin", cache: "no-store" })
      .then(function (r) {
        if (r.status === 401) {
          location.href = "/login?next=/app";
          throw new Error("auth");
        }
        if (r.status === 402) {
          location.href = "/billing?expired=1";
          throw new Error("billing");
        }
        if (!r.ok) throw new Error("sync " + r.status);
        return r.json();
      })
      .then(function (res) {
        syncing = false;
        if (scope && res.scope !== scope && !full) {
          // تغيّرت صلاحيات المستخدم (مثلاً وافق المدير على طلبه): تحميل كامل
          scope = res.scope;
          return sync(true);
        }
        scope = res.scope;
        var touched = {};
        if (full) {
          Object.keys(store).forEach(function (c) {
            store[c] = new Map();
            touched[c] = 1;
          });
        }
        (res.rows || []).forEach(function (row) {
          var m = colMap(row.col);
          if (row.deleted) m.delete(row.id);
          else m.set(row.id, row.data);
          touched[row.col] = 1;
        });
        if (res.cursor) cursor = res.cursor;
        if (!loaded) {
          loaded = true;
          emitAll();
        } else {
          Object.keys(touched).forEach(emit);
        }
      })
      .catch(function (e) {
        syncing = false;
        if (String(e && e.message).indexOf("sync") === 0) console.warn(e);
      });
  }

  function send(method, col, id, data) {
    return fetch("/api/data/doc", {
      method: method,
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ col: col, id: id, data: data }),
    }).then(function (r) {
      if (!r.ok) {
        return r
          .json()
          .catch(function () {
            return {};
          })
          .then(function (j) {
            // نعيد البيانات من الخادم حتى يرجع العرض لحالته الصحيحة
            sync(true);
            var err = new Error((j.error || "save failed") + " " + r.status);
            throw err;
          });
      }
      return r.json();
    });
  }

  var db = {
    collection: function (col) {
      return {
        onSnapshot: function (fn) {
          (listeners[col] || (listeners[col] = [])).push(fn);
          if (loaded) fn(snapshot(col));
          return function () {
            listeners[col] = (listeners[col] || []).filter(function (x) {
              return x !== fn;
            });
          };
        },
      };
    },
    doc: function (path) {
      var i = path.indexOf("/");
      var col = path.slice(0, i);
      var id = path.slice(i + 1);
      return {
        set: function (obj) {
          var data = JSON.parse(JSON.stringify(obj));
          colMap(col).set(id, data); // عرض فوري
          emit(col);
          return send("PUT", col, id, data).then(function (res) {
            if (res && res.data) {
              colMap(col).set(id, res.data);
              emit(col);
            }
          });
        },
        delete: function () {
          colMap(col).delete(id);
          emit(col);
          return send("DELETE", col, id);
        },
      };
    },
  };

  // ---------- المستخدم ----------
  var profiles = {};
  profiles[ME.id] = { name: ME.name, email: ME.email };
  var user = {
    isOwner: function () {
      return Promise.resolve(!!ME.owner);
    },
    id: function () {
      return Promise.resolve(ME.id);
    },
    me: function () {
      return Promise.resolve({ name: ME.name, email: ME.email });
    },
    all: function () {
      return fetch("/api/profiles/all", { credentials: "same-origin", cache: "no-store" }).then(function (r) {
        return r.ok ? r.json() : [];
      });
    },
    search: function (q) {
      return fetch("/api/profiles/search", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ q: q || "" }),
      }).then(function (r) {
        return r.ok ? r.json() : [];
      });
    },
    profiles: function (ids) {
      return fetch("/api/profiles", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: ids }),
      })
        .then(function (r) {
          return r.ok ? r.json() : {};
        })
        .then(function (p) {
          Object.assign(profiles, p || {});
          return p || {};
        });
    },
  };

  // ---------- مساعد القهوة ----------
  function currentCafe() {
    try {
      return JSON.parse(localStorage.getItem("qc.cafe") || '""');
    } catch (e) {
      return "";
    }
  }
  function sample(messages, opts) {
    opts = opts || {};
    return fetch("/api/ai", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: messages, cafe: opts.cafe || currentCafe() }),
    }).then(function (r) {
      if (!r.ok || !r.body) {
        return r
          .json()
          .catch(function () {
            return {};
          })
          .then(function (j) {
            var e = new Error(j.error || "ai");
            e.code = r.status === 429 ? "rate_limited" : r.status === 403 ? "not_granted" : "error";
            throw e;
          });
      }
      var reader = r.body.getReader();
      var dec = new TextDecoder();
      var text = "";
      function pump() {
        return reader.read().then(function (x) {
          if (x.done) return { text: text };
          text += dec.decode(x.value, { stream: true });
          if (opts.onText) opts.onText({ text: text });
          return pump();
        });
      }
      return pump();
    });
  }

  // ---------- التنزيلات ----------
  var downloads = {
    save: function (o) {
      var d = o.data;
      var blob = d instanceof Blob ? d : new Blob([d]);
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = o.filename || "file";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 1500);
      return Promise.resolve();
    },
  };

  // ---------- الصور ----------
  var assets = {
    // opts.cafe: مقهى الصورة · opts.priv: صورة خاصة ببيانات موظف
    upload: function (blob, opts) {
      opts = opts || {};
      var headers = { "content-type": blob.type || "image/jpeg", "x-cafe": opts.cafe || currentCafe() };
      if (opts.priv) headers["x-private"] = "1";
      return fetch("/api/assets/upload", {
        method: "POST",
        credentials: "same-origin",
        headers: headers,
        body: blob,
      }).then(function (r) {
        if (!r.ok) throw new Error("upload");
        return r.json();
      });
    },
  };

  // ---------- الانضمام برمز الدعوة (يُتحقق منه في الخادم) ----------
  window.__qcJoin = function (code) {
    return fetch("/api/join", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: code }),
    })
      .then(function (r) {
        return r.json();
      })
      .then(function (res) {
        sync(true);
        return res;
      });
  };

  var caps = { db: db, user: user, sample: sample, downloads: downloads, assets: assets };
  window.claude = {
    use: function (name) {
      return Promise.resolve(caps[name] || null);
    },
  };

  sync(true);
  setInterval(function () {
    if (document.visibilityState === "visible") sync(false);
  }, POLL_MS);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") sync(false);
  });

  // ---------- زر الحساب (بجانب اسم المستخدم في الرأس) ----------
  document.addEventListener("DOMContentLoaded", function () {
    var a = document.createElement("a");
    a.href = "/account";
    a.id = "qcAccount";
    a.className = "tag";
    a.textContent = ME.owner ? "⚙ الحساب والإدارة" : "⚙ حسابي";
    a.setAttribute(
      "style",
      "background:var(--hsoft);color:var(--hink);border-color:var(--hsoft);text-decoration:none;white-space:nowrap",
    );
    var who = document.getElementById("who");
    if (who && who.parentNode) who.parentNode.insertBefore(a, who.nextSibling);
    else document.body.appendChild(a);
  });
})();
