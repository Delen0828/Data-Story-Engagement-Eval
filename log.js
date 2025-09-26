
(function(){
  const CST = {};
  const cfg = {
    sampleHz: 60,                 // rAF-sampled pointer rate (Hz)
    capturePrintableKeys: false,  // false = mask printable keys as "PRINTABLE"
    logTextInputs: "length",      // "none" | "length" | "value" (value not recommended)
    uploadUrl: null,              // optional server endpoint for JSON batches (null = disabled)
    batchSize: 1000,              // JSON batch size if uploadUrl is set
    flushMs: 5000                 // periodic JSON flush interval if uploadUrl is set
  };

  const cols = [
    "session_id","t_rel_ms","t_abs_ms","t_iso","type",
    "x","y","nx","ny","sx","sy","dx","dy",
    "vh","vw","dpr","target","btn",
    "key","code","altKey","ctrlKey","metaKey","shiftKey","repeat",
    "val_len","page_url","page_title","note"
  ];

  const dpr = window.devicePixelRatio || 1;
  const sessionId = crypto?.randomUUID ? crypto.randomUUID()
                                       : (Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,10));
  const ua = navigator.userAgent;

  let running = false;
  let buf = [];               // CSV rows (as arrays in column order)
  let jsonBuf = [];           // optional JSON buffer if uploadUrl is used
  let lastRAF = 0;
  let pendingMove = null;

  function nowAbs(){ return performance.timeOrigin + performance.now(); }
  function nowRel(){ return performance.now(); }
  function toISO(ms){ try { return new Date(ms).toISOString(); } catch(_){ return ""; } }

  function cssTarget(el){
    if (!el || !el.tagName) return "";
    if (el.id) return `#${el.id}`;
    const cls = (el.className || "").toString().trim().replace(/\s+/g,".");
    return (cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase());
  }
  function isPasswordField(el){
    return el && ((el.tagName==="INPUT" && el.type && el.type.toLowerCase()==="password"));
  }
  function isTextInput(el){
    if (!el) return false;
    if (isPasswordField(el)) return false;
    const tag = el.tagName;
    const type = (el.type||"").toLowerCase();
    if (tag==="TEXTAREA") return true;
    if (tag==="INPUT" && ["text","email","search","tel","url","number"].includes(type)) return true;
    if (el.isContentEditable) return true;
    return false;
  }
  function isPrintableKey(e){
    // printable if key is a single visible character (rough heuristic)
    return e.key && e.key.length === 1;
  }

  function baseRow(){
    const abs = nowAbs();
    return {
      session_id: sessionId,
      t_rel_ms: Math.round(nowRel()),
      t_abs_ms: Math.round(abs),
      t_iso: toISO(abs),
      type: "", x:"", y:"", nx:"", ny:"", sx:"", sy:"", dx:"", dy:"",
      vh: window.innerHeight, vw: window.innerWidth, dpr,
      target:"", btn:"", key:"", code:"",
      altKey:"", ctrlKey:"", metaKey:"", shiftKey:"", repeat:"",
      val_len:"", page_url: location.href, page_title: document.title, note:""
    };
  }

  function pushRow(o){
    const row = cols.map(k => (o[k] ?? ""));
    buf.push(row);
    if (cfg.uploadUrl){
      jsonBuf.push(o);
      if (jsonBuf.length >= cfg.batchSize) flushJSON();
    }
  }

  function mark(note){
    const o = baseRow(); o.type = "mark"; o.note = note || "";
    pushRow(o);
  }

  // ---------- Events ----------
  function onPointerMove(e){
    pendingMove = {
      t: performance.now(),
      x: e.clientX, y: e.clientY
    };
  }
  function onMouseMove(e){ if (!window.PointerEvent) onPointerMove(e); }

  function rafLoop(ts){
    if (!running) return;
    const minDt = 1000 / cfg.sampleHz;
    if (pendingMove && (ts - lastRAF >= minDt)){
      const {x,y} = pendingMove;
      const o = baseRow();
      o.type="move"; o.x=x; o.y=y;
      o.nx = (x / window.innerWidth).toFixed(6);
      o.ny = (y / window.innerHeight).toFixed(6);
      o.target = cssTarget(document.elementFromPoint(x,y));
      pushRow(o);
      lastRAF = ts;
      pendingMove = null;
    }
    requestAnimationFrame(rafLoop);
  }

  function onScroll(){
    const o = baseRow(); o.type="scroll";
    o.sx = window.scrollX; o.sy = window.scrollY;
    pushRow(o);
  }
  function onWheel(e){
    // Normalize delta to pixels
    let k = 1;
    if (e.deltaMode === 1) k = 16;                 // lines → px (approx)
    else if (e.deltaMode === 2) k = window.innerHeight; // pages → px
    const o = baseRow(); o.type="wheel";
    o.dx = Math.round(e.deltaX * k);
    o.dy = Math.round(e.deltaY * k);
    o.sx = window.scrollX; o.sy = window.scrollY;
    pushRow(o);
  }

  function onPointerDown(e){
    const o = baseRow(); o.type="down";
    o.x=e.clientX; o.y=e.clientY; o.btn=e.button; o.target=cssTarget(e.target);
    pushRow(o);
  }
  function onPointerUp(e){
    const o = baseRow(); o.type="up";
    o.x=e.clientX; o.y=e.clientY; o.btn=e.button; o.target=cssTarget(e.target);
    pushRow(o);
  }
  function onClick(e){
    const o = baseRow(); o.type="click";
    o.x=e.clientX; o.y=e.clientY; o.btn=e.button; o.target=cssTarget(e.target);
    pushRow(o);
  }

  function onResize(){
    const o = baseRow(); o.type="resize"; o.vh=window.innerHeight; o.vw=window.innerWidth;
    pushRow(o);
  }

  function onKey(e, phase){ // phase: "keydown" | "keyup"
    const o = baseRow();
    o.type = phase;
    const tgt = e.target;
    o.target = cssTarget(tgt);
    const printable = isPrintableKey(e);

    if (cfg.capturePrintableKeys || !printable){
      // record the actual key name for non-printables; for printable, either actual or "PRINTABLE"
      o.key  = printable && !cfg.capturePrintableKeys ? "PRINTABLE" : e.key;
    } else {
      o.key  = "PRINTABLE";
    }
    o.code = e.code;
    o.altKey = e.altKey ? 1 : 0;
    o.ctrlKey = e.ctrlKey ? 1 : 0;
    o.metaKey = e.metaKey ? 1 : 0;
    o.shiftKey = e.shiftKey ? 1 : 0;
    o.repeat = e.repeat ? 1 : 0;

    // Optional logging of input lengths (never passwords)
    if (cfg.logTextInputs !== "none" && isTextInput(tgt)){
      if (cfg.logTextInputs === "length"){
        try {
          const val = tgt.isContentEditable ? (tgt.innerText||"") : (tgt.value||"");
          o.val_len = (""+val).length;
        } catch(_) {}
      } else if (cfg.logTextInputs === "value" && !isPasswordField(tgt)){
        // WARNING: captures typed text. Use only with explicit consent.
        try {
          const val = tgt.isContentEditable ? (tgt.innerText||"") : (tgt.value||"");
          o.note = "value=" + (""+val).replace(/\r?\n/g," ");
        } catch(_) {}
      }
    }
    pushRow(o);
  }

  function onVisibility(){
    const o = baseRow(); o.type = "visibility:" + document.visibilityState;
    pushRow(o);
    if (cfg.uploadUrl && document.visibilityState === "hidden") flushJSON(true);
  }

  // ---------- JSON Flush (optional server) ----------
  let flushTimer = null;
  function flushJSON(useBeacon=false){
    if (!jsonBuf.length || !cfg.uploadUrl) return;
    const payload = JSON.stringify({
      session_id: sessionId,
      ua, dpr, cols,
      events: jsonBuf.splice(0)
    });
    if (useBeacon && navigator.sendBeacon){
      navigator.sendBeacon(cfg.uploadUrl, payload);
    } else {
      fetch(cfg.uploadUrl, { method:"POST", headers:{ "Content-Type":"application/json" }, body: payload, keepalive:true })
        .catch(()=>{});
    }
  }

  // ---------- CSV ----------
  function csvEscape(v){
    if (v === null || v === undefined) return "";
    v = String(v);
    if (/[",\n]/.test(v)) return '"' + v.replace(/"/g,'""') + '"';
    return v;
  }
  function getCSV(){
    const header = cols.join(",") + "\n";
    const lines = buf.map(row => row.map(csvEscape).join(",")).join("\n");
    return header + lines + "\n";
  }
  function downloadCSV(filename){
    const name = filename || `telemetry_${sessionId}_${Date.now()}.csv`;
    const blob = new Blob([getCSV()], {type: "text/csv;charset=utf-8"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  // ---------- Control ----------
  function start(options){
    if (options) Object.assign(cfg, options);
    if (running) return;
    running = true;

    // session start mark
    mark("session_start");

    window.addEventListener("pointermove", onPointerMove, {passive:true});
    window.addEventListener("mousemove",   onMouseMove,   {passive:true}); // fallback
    window.addEventListener("pointerdown", onPointerDown, {passive:true});
    window.addEventListener("pointerup",   onPointerUp,   {passive:true});
    window.addEventListener("click",       onClick,       {passive:true});
    window.addEventListener("scroll",      onScroll,      {passive:true});
    window.addEventListener("wheel",       onWheel,       {passive:true});
    window.addEventListener("resize",      onResize,      {passive:true});
    document.addEventListener("visibilitychange", onVisibility, {passive:true});

    window.addEventListener("keydown", e=>onKey(e,"keydown"), {passive:true});
    window.addEventListener("keyup",   e=>onKey(e,"keyup"),   {passive:true});

    if (cfg.logTextInputs !== "none"){
      window.addEventListener("input", (e)=>{
        // Log input lengths as separate samples (type "input")
        if (!isTextInput(e.target) || isPasswordField(e.target)) return;
        if (cfg.logTextInputs === "length"){
          const o = baseRow(); o.type="input"; o.target=cssTarget(e.target);
          try {
            const val = e.target.isContentEditable ? (e.target.innerText||"") : (e.target.value||"");
            o.val_len = (""+val).length;
          } catch(_){}
          pushRow(o);
        } else if (cfg.logTextInputs === "value"){
          const o = baseRow(); o.type="input"; o.target=cssTarget(e.target);
          try {
            const val = e.target.isContentEditable ? (e.target.innerText||"") : (e.target.value||"");
            o.note = "value=" + (""+val).replace(/\r?\n/g," ");
          } catch(_){}
          pushRow(o);
        }
      }, {passive:true});
    }

    requestAnimationFrame(rafLoop);

    // JSON periodic flush if enabled
    if (cfg.uploadUrl){
      flushTimer = setInterval(()=>flushJSON(false), cfg.flushMs);
      window.addEventListener("pagehide", ()=>flushJSON(true));
    }
  }

  function stop(){
    if (!running) return;
    running = false;
    mark("session_stop");

    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("mousemove",   onMouseMove);
    window.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointerup",   onPointerUp);
    window.removeEventListener("click",       onClick);
    window.removeEventListener("scroll",      onScroll);
    window.removeEventListener("wheel",       onWheel);
    window.removeEventListener("resize",      onResize);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("keydown", e=>onKey(e,"keydown"));
    window.removeEventListener("keyup",   e=>onKey(e,"keyup"));

    if (flushTimer){ clearInterval(flushTimer); flushTimer=null; }
  }

  function clear(){ buf = []; jsonBuf = []; }

  // expose controls
  CST.start = start;
  CST.stop = stop;
  CST.downloadCSV = downloadCSV;
  CST.clear = clear;
  CST.mark = mark;
  CST.getCSV = getCSV;
  Object.defineProperty(CST, "columns", { get: ()=>cols.slice() });
  window.CST = CST;

  // Auto-start with safe defaults
  start();
})();
