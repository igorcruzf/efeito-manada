/* salas.js — salas de jogo da Igoteca. Gerado por lib/build.mjs; não edite à mão. */
"use strict";
var Salas = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // lib/src/index.ts
  var index_exports = {};
  __export(index_exports, {
    CODE_LENGTH: () => CODE_LENGTH,
    DEFAULT_BROKERS: () => DEFAULT_BROKERS,
    Room: () => Room,
    Roster: () => Roster,
    SYSTEM: () => SYSTEM,
    SalaError: () => SalaError,
    VERSION: () => VERSION,
    cleanName: () => cleanName,
    compareEvents: () => compareEvents,
    cryptoAvailable: () => cryptoAvailable,
    defaultStore: () => defaultStore,
    derive: () => derive,
    forgetRoom: () => forgetRoom,
    isValidEvent: () => isValidEvent,
    kickVotesNeeded: () => kickVotesNeeded,
    lastName: () => lastName,
    memoryStore: () => memoryStore,
    newCode: () => newCode,
    newId: () => newId,
    normalizeCode: () => normalizeCode,
    openRoom: () => openRoom,
    recentRooms: () => recentRooms,
    rememberName: () => rememberName,
    seededRandom: () => seededRandom
  });

  // lib/src/crypto.ts
  var enc = new TextEncoder();
  var dec = new TextDecoder();
  var hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  function cryptoAvailable() {
    return typeof crypto !== "undefined" && !!crypto.subtle;
  }
  async function roomTopic(game, code) {
    const digest = await crypto.subtle.digest("SHA-256", enc.encode(`igoteca-topic:${game}:${code}`));
    return `igoteca/v1/${game}/${hex(digest).slice(0, 32)}`;
  }
  async function roomKey(game, code) {
    const base = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: enc.encode(`igoteca-salas-v1:${game}`), iterations: 5e4, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }
  async function seal(key, data) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(data)));
    const out = new Uint8Array(12 + cipher.byteLength);
    out.set(iv, 0);
    out.set(new Uint8Array(cipher), 12);
    return out;
  }
  async function unseal(key, bytes) {
    if (bytes.byteLength < 13) return void 0;
    try {
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
      return JSON.parse(dec.decode(plain));
    } catch {
      return void 0;
    }
  }

  // lib/src/ids.ts
  var ID_CHARS = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function randomBytes(n) {
    return crypto.getRandomValues(new Uint8Array(n));
  }
  function newId() {
    return Array.from(randomBytes(16), (b) => ID_CHARS[b % ID_CHARS.length]).join("");
  }
  var CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  var CODE_LENGTH = 4;
  function newCode(length = CODE_LENGTH) {
    return Array.from(randomBytes(length), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  }
  function normalizeCode(input) {
    return String(input || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  }
  function seededRandom(seed) {
    let h = 1779033703 ^ seed.length;
    for (let i = 0; i < seed.length; i++) {
      h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
      h = h << 13 | h >>> 19;
    }
    const next = () => {
      h = Math.imul(h ^ h >>> 16, 2246822507);
      h = Math.imul(h ^ h >>> 13, 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
    let a = next();
    let b = next();
    let c = next();
    let d = next();
    return () => {
      a >>>= 0;
      b >>>= 0;
      c >>>= 0;
      d >>>= 0;
      let t = a + b | 0;
      a = b ^ b >>> 9;
      b = c + (c << 3) | 0;
      c = c << 21 | c >>> 11;
      d = d + 1 | 0;
      t = t + d | 0;
      c = c + t | 0;
      return (t >>> 0) / 4294967296;
    };
  }

  // lib/src/log.ts
  var SYSTEM = {
    create: "$create",
    join: "$join",
    rename: "$rename",
    away: "$away",
    back: "$back",
    leave: "$leave",
    /** Voto para tirar alguém da mesa: data = { player, vote: true | false }. */
    kick: "$kick",
    /** A mesa vai para outro jogo: data = { game, code }. Sem `game`, cancela a troca. */
    goto: "$goto",
    /** Quem organiza passa o papel para outra pessoa: data = { player }. */
    host: "$host"
  };
  function kickVotesNeeded(eligible) {
    if (eligible <= 1) return 1;
    return Math.max(2, Math.ceil(eligible / 2));
  }
  var SalaError = class extends Error {
    constructor(message, code, player) {
      super(message);
      this.code = code;
      this.player = player;
      this.name = "SalaError";
    }
  };
  var Roster = class {
    constructor() {
      this.list = [];
      /** Quem recebeu a organização ($host), se alguém passou. */
      this.chosenHost = null;
    }
    get(id) {
      return id ? this.list.find((p) => p.id === id) : void 0;
    }
    /** Na sala (inclui ausentes). */
    active() {
      return this.list.filter((p) => !p.left);
    }
    /** Na sala e participando (não ausentes). */
    present() {
      return this.list.filter((p) => !p.left && !p.away);
    }
    isPresent(id) {
      const p = this.get(id);
      return !!p && !p.left && !p.away;
    }
    /**
     * Quem "manda" na sala (começar partida, mudar opções): o primeiro a chegar que ainda está
     * participando. Se essa pessoa sair ou ficar ausente, a vez passa sozinha para a próxima. Quem
     * organiza também pode passar o papel: aí é quem recebeu, enquanto estiver participando.
     */
    host() {
      var _a;
      if (this.isPresent(this.chosenHost)) return this.get(this.chosenHost);
      return (_a = this.present()[0]) != null ? _a : this.active()[0];
    }
    byName(name) {
      const key = nameKey(name);
      return this.list.find((p) => !p.left && nameKey(p.name) === key);
    }
    snapshot() {
      return this.list.map((p) => ({ ...p }));
    }
    restore(snap) {
      this.list.length = 0;
      this.list.push(...snap);
    }
  };
  var cleanName = (name) => String(name != null ? name : "").replace(/\s+/g, " ").trim().slice(0, 24);
  var nameKey = (name) => cleanName(name).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  function compareEvents(a, b) {
    return a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  }
  var isShortString = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;
  function isValidEvent(x) {
    if (!x || typeof x !== "object") return false;
    const e = x;
    return isShortString(e.id, 40) && isShortString(e.by, 40) && isShortString(e.type, 40) && // inteiro seguro: com valores enormes, maxTs + 1 === maxTs e a ordem dos eventos se perde
    Number.isSafeInteger(e.ts) && e.ts > 0;
  }
  function contextFor(event, roster) {
    const random = seededRandom(event.id);
    const randomInt = (n) => Math.floor(random() * n);
    return {
      event,
      roster,
      random,
      randomInt,
      shuffle(items) {
        const a = items.slice();
        for (let i = a.length - 1; i > 0; i--) {
          const j = randomInt(i + 1);
          [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
      }
    };
  }
  function cloneState(state) {
    if (state === null || typeof state !== "object") return state;
    return typeof structuredClone === "function" ? structuredClone(state) : JSON.parse(JSON.stringify(state));
  }
  var messageOf = (e) => e instanceof Error && e.message || "N\xE3o deu certo.";
  function derive(game, events) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n, _o, _p;
    const sorted = [...events].sort(compareEvents);
    const out = {
      created: false,
      createdBy: null,
      options: void 0,
      version: null,
      state: null,
      roster: new Roster(),
      rejected: /* @__PURE__ */ new Map(),
      rejectedCodes: /* @__PURE__ */ new Map(),
      kickVotes: /* @__PURE__ */ new Map(),
      goto: null,
      hostPass: null
    };
    const { roster } = out;
    let order = 0;
    for (const ev of sorted) {
      const ctx = contextFor(ev, roster);
      const snap = roster.snapshot();
      const before = out.state;
      if (out.created) out.state = cloneState(before);
      const votesBefore = out.kickVotes;
      if (ev.type === SYSTEM.kick || ev.type === SYSTEM.leave) out.kickVotes = new Map(votesBefore);
      try {
        if (ev.type === SYSTEM.create) {
          if (out.created) throw new SalaError("Essa sala j\xE1 existe.", "exists");
          const options = (_b = (_a = ev.data) == null ? void 0 : _a.options) != null ? _b : {};
          out.state = game.setup(options, ctx);
          out.created = true;
          out.createdBy = ev.by;
          const version = (_c = ev.data) == null ? void 0 : _c.version;
          out.version = typeof version === "number" ? version : null;
          out.options = options;
          continue;
        }
        if (!out.created) throw new SalaError("Sala n\xE3o encontrada.", "missing");
        const apply = (event) => {
          var _a2;
          return (_a2 = game.apply) == null ? void 0 : _a2.call(game, out.state, event, event === ev ? ctx : { ...ctx, event });
        };
        switch (ev.type) {
          case SYSTEM.join: {
            const name = cleanName((_d = ev.data) == null ? void 0 : _d.name);
            if (!name) throw new SalaError("Escreva seu nome.", "name");
            const existing = roster.get(ev.by);
            if (existing && !existing.left) throw new SalaError("Voc\xEA j\xE1 est\xE1 na sala.", "joined");
            if (existing == null ? void 0 : existing.kicked) throw new SalaError("Voc\xEA foi tirado desta sala pela mesa.", "kicked");
            const clash = roster.byName(name);
            if (clash && clash.id !== ev.by) throw new SalaError("J\xE1 tem algu\xE9m com esse nome na sala.", "name_taken", clash);
            if (game.maxPlayers && roster.active().length >= game.maxPlayers) throw new SalaError("Essa sala est\xE1 cheia.", "full");
            if (existing) Object.assign(existing, { name, left: false, away: false });
            else roster.list.push({ id: ev.by, name, order: order++, joinedAt: ev.ts, away: false, left: false });
            apply(ev);
            break;
          }
          case SYSTEM.rename: {
            const me = roster.get(ev.by);
            if (!me || me.left) throw new SalaError("Voc\xEA n\xE3o est\xE1 nesta sala.", "not_joined");
            const name = cleanName((_e = ev.data) == null ? void 0 : _e.name);
            if (!name) throw new SalaError("Escreva seu nome.", "name");
            const clash = roster.byName(name);
            if (clash && clash.id !== ev.by) throw new SalaError("J\xE1 tem algu\xE9m com esse nome na sala.", "name_taken", clash);
            me.name = name;
            apply(ev);
            break;
          }
          case SYSTEM.away: {
            const target = roster.get((_f = ev.data) == null ? void 0 : _f.player);
            if (!target || target.left || target.away) throw new SalaError("Nada a fazer.", "noop");
            target.away = true;
            apply({ ...ev, data: { player: target.id } });
            break;
          }
          case SYSTEM.back: {
            const me = roster.get(ev.by);
            if (!me || me.left || !me.away) throw new SalaError("Nada a fazer.", "noop");
            me.away = false;
            apply(ev);
            break;
          }
          case SYSTEM.leave: {
            const target = roster.get((_h = (_g = ev.data) == null ? void 0 : _g.player) != null ? _h : ev.by);
            if (!target || target.left) throw new SalaError("Essa pessoa j\xE1 saiu.", "noop");
            if (target.id !== ev.by) throw new SalaError("Para tirar algu\xE9m, a mesa vota.", "not_allowed");
            target.left = true;
            target.away = false;
            apply({ ...ev, data: { player: target.id } });
            out.kickVotes.delete(target.id);
            break;
          }
          case SYSTEM.kick: {
            const voter = roster.get(ev.by);
            if (!voter || voter.left) throw new SalaError("Voc\xEA n\xE3o est\xE1 nesta sala.", "not_joined");
            const target = roster.get((_i = ev.data) == null ? void 0 : _i.player);
            if (!target || target.left) throw new SalaError("Essa pessoa j\xE1 saiu.", "noop");
            if (target.id === voter.id) throw new SalaError("Para sair, use o bot\xE3o Sair.", "not_allowed");
            if (voter.away) {
              voter.away = false;
              apply({ ...ev, type: SYSTEM.back, data: {} });
            }
            const votes = new Set((_j = out.kickVotes.get(target.id)) != null ? _j : []);
            if (((_k = ev.data) == null ? void 0 : _k.vote) === false) votes.delete(voter.id);
            else votes.add(voter.id);
            const eligible = roster.present().filter((p) => p.id !== target.id);
            const count = eligible.filter((p) => votes.has(p.id)).length;
            if (votes.has(voter.id) && count >= kickVotesNeeded(eligible.length)) {
              target.left = true;
              target.away = false;
              target.kicked = true;
              apply({ ...ev, type: SYSTEM.leave, data: { player: target.id, kicked: true } });
              out.kickVotes.delete(target.id);
            } else if (votes.size) out.kickVotes.set(target.id, [...votes]);
            else out.kickVotes.delete(target.id);
            break;
          }
          case SYSTEM.host: {
            if (((_l = roster.host()) == null ? void 0 : _l.id) !== ev.by) throw new SalaError("S\xF3 quem organiza a sala pode passar a organiza\xE7\xE3o.", "not_allowed");
            const target = roster.get((_m = ev.data) == null ? void 0 : _m.player);
            if (!target || !roster.isPresent(target.id)) throw new SalaError("Essa pessoa n\xE3o est\xE1 na sala agora.", "noop");
            if (target.id === ev.by) throw new SalaError("Voc\xEA j\xE1 organiza a sala.", "noop");
            roster.chosenHost = target.id;
            out.hostPass = { id: ev.id, ts: ev.ts, by: ev.by, to: target.id };
            break;
          }
          case SYSTEM.goto: {
            const me = roster.get(ev.by);
            if (!me || me.left) throw new SalaError("Voc\xEA n\xE3o est\xE1 nesta sala.", "not_joined");
            const { game: to, code } = (_n = ev.data) != null ? _n : {};
            const cancels = to === void 0 || to === null;
            if (((_o = roster.host()) == null ? void 0 : _o.id) !== me.id && !(cancels && ((_p = out.goto) == null ? void 0 : _p.by) === me.id)) throw new SalaError("Quem organiza a sala \xE9 quem troca de jogo.", "not_allowed");
            if (cancels) {
              out.goto = null;
              break;
            }
            if (typeof to !== "string" || !/^[a-z0-9-]{1,40}$/.test(to)) throw new SalaError("Jogo desconhecido.", "game");
            if (typeof code !== "string" || !/^[A-Z0-9]{0,12}$/.test(code)) throw new SalaError("C\xF3digo de sala inv\xE1lido.", "code");
            out.goto = { id: ev.id, ts: ev.ts, by: ev.by, game: to, code };
            break;
          }
          default: {
            if (ev.type.startsWith("$")) throw new SalaError("Evento desconhecido.", "unknown");
            const me = roster.get(ev.by);
            if (!me || me.left) throw new SalaError("Voc\xEA n\xE3o est\xE1 nesta sala.", "not_joined");
            if (me.away) {
              me.away = false;
              apply({ ...ev, type: SYSTEM.back, data: {} });
            }
            apply(ev);
          }
        }
      } catch (e) {
        roster.restore(snap);
        out.state = before;
        out.kickVotes = votesBefore;
        out.rejected.set(ev.id, messageOf(e));
        if (e instanceof SalaError && e.code) out.rejectedCodes.set(ev.id, e.code);
      }
    }
    return out;
  }

  // lib/src/mqtt.ts
  var enc2 = new TextEncoder();
  var dec2 = new TextDecoder();
  function str(s) {
    const b = enc2.encode(s);
    const out = new Uint8Array(2 + b.length);
    out[0] = b.length >> 8;
    out[1] = b.length & 255;
    out.set(b, 2);
    return out;
  }
  function concat(parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
  function remainingLength(n) {
    const out = [];
    do {
      let byte = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) byte |= 128;
      out.push(byte);
    } while (n > 0);
    return Uint8Array.from(out);
  }
  function packet(first, body) {
    const payload = concat(body);
    return concat([Uint8Array.of(first), remainingLength(payload.length), payload]);
  }
  var encodeConnect = (clientId, keepalive) => packet(16, [str("MQTT"), Uint8Array.of(4, 2, keepalive >> 8, keepalive & 255), str(clientId)]);
  var encodeSubscribe = (id, topics) => packet(130, [Uint8Array.of(id >> 8, id & 255), ...topics.flatMap((t) => [str(t), Uint8Array.of(0)])]);
  var encodePublish = (topic, payload, retain) => packet(48 | (retain ? 1 : 0), [str(topic), payload]);
  var PacketReader = class {
    constructor() {
      this.buf = new Uint8Array(0);
    }
    push(chunk) {
      this.buf = this.buf.length ? concat([this.buf, chunk]) : chunk;
      const out = [];
      for (; ; ) {
        if (this.buf.length < 2) break;
        let len = 0;
        let mult = 1;
        let i = 1;
        let complete = false;
        for (; i < Math.min(this.buf.length, 5); i++) {
          len += (this.buf[i] & 127) * mult;
          mult *= 128;
          if (!(this.buf[i] & 128)) {
            complete = true;
            break;
          }
        }
        if (!complete) {
          if (this.buf.length >= 5) throw new Error("pacote MQTT malformado");
          break;
        }
        const start = i + 1;
        if (this.buf.length < start + len) break;
        out.push({ type: this.buf[0] >> 4, flags: this.buf[0] & 15, body: this.buf.slice(start, start + len) });
        this.buf = this.buf.slice(start + len);
      }
      return out;
    }
  };
  function decodePublish(p) {
    const tlen = p.body[0] << 8 | p.body[1];
    const topic = dec2.decode(p.body.subarray(2, 2 + tlen));
    let at = 2 + tlen;
    let packetId;
    if (p.flags >> 1 & 3) {
      packetId = p.body[at] << 8 | p.body[at + 1];
      at += 2;
    }
    return { topic, payload: p.body.slice(at), packetId };
  }
  var KEEPALIVE_S = 30;
  var MqttLink = class {
    constructor(url, topics, handlers) {
      this.url = url;
      this.topics = topics;
      this.handlers = handlers;
      this.status = "connecting";
      this.reader = new PacketReader();
      this.retryDelay = 1e3;
      this.lastHeard = 0;
      this.stopped = false;
      this.packetId = 1;
    }
    start() {
      this.stopped = false;
      this.open();
    }
    stop() {
      this.stopped = true;
      clearTimeout(this.retryTimer);
      this.teardown();
      this.setStatus("offline");
    }
    /** Reconecta já (o celular saiu do bloqueio, a rede voltou…). */
    nudge() {
      if (this.stopped) return;
      if (this.status === "online") {
        this.send(Uint8Array.of(192, 0));
        return;
      }
      clearTimeout(this.retryTimer);
      this.retryDelay = 1e3;
      this.open();
    }
    publish(topic, payload, retain = false) {
      if (this.status !== "online") return false;
      return this.send(encodePublish(topic, payload, retain));
    }
    send(bytes) {
      if (!this.ws || this.ws.readyState !== 1) return false;
      try {
        this.ws.send(bytes);
        return true;
      } catch {
        return false;
      }
    }
    open() {
      this.teardown();
      this.setStatus("connecting");
      let ws;
      try {
        ws = new WebSocket(this.url, "mqtt");
      } catch {
        this.scheduleRetry();
        return;
      }
      ws.binaryType = "arraybuffer";
      this.ws = ws;
      this.reader = new PacketReader();
      this.connectTimer = setTimeout(() => {
        if (this.ws === ws && this.status !== "online") this.fail();
      }, 1e4);
      ws.onopen = () => {
        if (this.ws !== ws) return;
        const clientId = "igo_" + Math.random().toString(36).slice(2, 14);
        this.send(encodeConnect(clientId, KEEPALIVE_S));
      };
      ws.onmessage = (e) => {
        if (this.ws !== ws || !(e.data instanceof ArrayBuffer)) return;
        this.lastHeard = Date.now();
        let packets;
        try {
          packets = this.reader.push(new Uint8Array(e.data));
        } catch {
          return this.fail();
        }
        for (const p of packets) this.handle(p);
      };
      ws.onclose = () => {
        if (this.ws === ws) this.fail();
      };
      ws.onerror = () => {
      };
    }
    handle(p) {
      switch (p.type) {
        case 2: {
          if (p.body[1] !== 0) return this.fail();
          const id = this.packetId++ & 65535 || 1;
          this.send(encodeSubscribe(id, this.topics));
          return;
        }
        case 9: {
          clearTimeout(this.connectTimer);
          if ([...p.body.subarray(2)].some((rc) => rc === 128)) return this.fail();
          clearTimeout(this.stableTimer);
          this.stableTimer = setTimeout(() => this.retryDelay = 1e3, 1e4);
          this.lastHeard = Date.now();
          clearInterval(this.pingTimer);
          this.pingTimer = setInterval(() => {
            if (Date.now() - this.lastHeard > KEEPALIVE_S * 1500) return this.fail();
            this.send(Uint8Array.of(192, 0));
          }, KEEPALIVE_S * 1e3 / 2);
          this.setStatus("online");
          this.handlers.onOnline();
          return;
        }
        case 3: {
          const { topic, payload, packetId } = decodePublish(p);
          if (packetId !== void 0) this.send(Uint8Array.of(64, 2, packetId >> 8, packetId & 255));
          this.handlers.onMessage(topic, payload);
          return;
        }
        default:
          return;
      }
    }
    fail() {
      this.teardown();
      if (this.stopped) return;
      this.setStatus("offline");
      this.scheduleRetry();
    }
    scheduleRetry() {
      clearTimeout(this.retryTimer);
      const delay = this.retryDelay;
      this.retryDelay = Math.min(this.retryDelay * 2, 3e4);
      this.retryTimer = setTimeout(() => this.open(), delay);
    }
    teardown() {
      clearTimeout(this.connectTimer);
      clearTimeout(this.stableTimer);
      clearInterval(this.pingTimer);
      const ws = this.ws;
      this.ws = void 0;
      if (ws) {
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        try {
          if (ws.readyState === 1) ws.send(Uint8Array.of(224, 0));
          ws.close();
        } catch {
        }
      }
    }
    setStatus(status) {
      if (status === this.status) return;
      this.status = status;
      this.handlers.onStatus(status);
    }
  };

  // lib/src/storage.ts
  function memoryStore() {
    const map = /* @__PURE__ */ new Map();
    return {
      get: (k) => {
        var _a;
        return (_a = map.get(k)) != null ? _a : null;
      },
      set: (k, v) => void map.set(k, v),
      remove: (k) => void map.delete(k)
    };
  }
  var fallback;
  function defaultStore() {
    try {
      const ls = globalThis.localStorage;
      if (ls) {
        const probe = "__salas_probe__";
        ls.setItem(probe, "1");
        ls.removeItem(probe);
        return {
          get: (k) => ls.getItem(k),
          set: (k, v) => {
            try {
              ls.setItem(k, v);
            } catch {
            }
          },
          remove: (k) => ls.removeItem(k)
        };
      }
    } catch {
    }
    return fallback != null ? fallback : fallback = memoryStore();
  }
  var PREFIX = "salas:v1:";
  var MAX_RECENT = 6;
  function readJson(store, key) {
    try {
      const raw = store.get(key);
      return raw ? JSON.parse(raw) : void 0;
    } catch {
      return void 0;
    }
  }
  var RoomStore = class {
    constructor(store, game, code) {
      this.store = store;
      this.game = game;
      this.code = code;
    }
    key(what) {
      return `${PREFIX}${this.game}:${this.code}:${what}`;
    }
    loadEvents() {
      const list = readJson(this.store, this.key("log"));
      return Array.isArray(list) ? list.filter(isValidEvent) : [];
    }
    saveEvents(events) {
      this.store.set(this.key("log"), JSON.stringify(events));
    }
    getMe() {
      return this.store.get(this.key("me"));
    }
    setMe(playerId, name) {
      if (playerId) this.store.set(this.key("me"), playerId);
      else this.store.remove(this.key("me"));
      this.touch(playerId, name);
    }
    /** Marca a sala como usada agora e esquece logs de salas antigas deste jogo. */
    touch(playerId, name) {
      var _a;
      const listKey = `${PREFIX}${this.game}:recent`;
      const list = ((_a = readJson(this.store, listKey)) != null ? _a : []).filter((r) => r && r.code !== this.code);
      list.unshift({ code: this.code, playerId, name, at: Date.now() });
      for (const old of list.slice(MAX_RECENT)) {
        for (const what of ["log", "me"]) this.store.remove(`${PREFIX}${this.game}:${old.code}:${what}`);
      }
      this.store.set(listKey, JSON.stringify(list.slice(0, MAX_RECENT)));
    }
  };
  function recentRooms(game, store = defaultStore()) {
    var _a;
    const list = (_a = readJson(store, `${PREFIX}${game}:recent`)) != null ? _a : [];
    return list.filter((r) => r && typeof r.code === "string");
  }
  function forgetRoom(game, code, store = defaultStore()) {
    var _a;
    for (const what of ["log", "me"]) store.remove(`${PREFIX}${game}:${code}:${what}`);
    const listKey = `${PREFIX}${game}:recent`;
    const list = ((_a = readJson(store, listKey)) != null ? _a : []).filter((r) => r && r.code !== code);
    store.set(listKey, JSON.stringify(list));
  }
  function lastName(store = defaultStore()) {
    var _a;
    return (_a = store.get(PREFIX + "name")) != null ? _a : "";
  }
  function rememberName(name, store = defaultStore()) {
    if (name) store.set(PREFIX + "name", name);
  }

  // lib/src/room.ts
  var DEFAULT_BROKERS = [
    // Retransmissor próprio (este repositório). Opcional.
    "wss://academia-4oto.onrender.com/mqtt",
    // Brokers públicos gratuitos: as salas funcionam só com eles.
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker.hivemq.com:8884/mqtt"
  ];
  var DEFAULT_TIMING = { hereEveryMs: 12e3, hereTtlMs: 35e3, tickMs: 3e3 };
  var EVENTS_PER_MESSAGE = 250;
  var MAX_SNAPSHOT_BYTES = 400 * 1024;
  var FOUND_SETTLE_MS = 1200;
  var SNAPSHOT_SETTLE_MS = 2500;
  var hasWindow = typeof window !== "undefined" && typeof document !== "undefined";
  var Room = class {
    constructor(game, code, options = {}) {
      this.game = game;
      this.events = /* @__PURE__ */ new Map();
      this.listeners = /* @__PURE__ */ new Set();
      this.clientId = newId();
      this.links = [];
      this.topicMsg = "";
      this.topicSnap = "";
      this.maxTs = 0;
      this.lastSeen = /* @__PURE__ */ new Map();
      this.onlineIds = /* @__PURE__ */ new Set();
      this.heard = /* @__PURE__ */ new Map();
      this.lastHere = 0;
      this.lastHelloAt = 0;
      this.startedAt = 0;
      /** Desde quando este aparelho está de fato escutando a sala (reinicia ao acordar do bloqueio). */
      this.listeningSince = 0;
      this.lastTickAt = 0;
      this.starting = false;
      this.closed = false;
      this.statusValue = "connecting";
      this.foundValue = "searching";
      this.backPending = false;
      this.removed = null;
      this.subscribe = (listener) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
      };
      this.getSnapshot = () => this.view;
      this.handleWake = () => {
        if (this.closed) return;
        if (hasWindow && document.visibilityState === "hidden") {
          this.flush();
          return;
        }
        this.wokeUp();
        this.maybeComeBack();
      };
      this.handleHide = () => {
        this.flush();
        void this.publishSnapshots(this.links, true);
        if (this.me && this.myPlayerActive()) void this.broadcast({ t: "bye", from: this.clientId, pid: this.me });
      };
      this.flush = () => {
        clearTimeout(this.saveTimer);
        this.store.saveEvents([...this.events.values()]);
      };
      var _a, _b, _c, _d;
      this.code = normalizeCode(code);
      if (!this.code) throw new SalaError("C\xF3digo de sala inv\xE1lido.", "code");
      this.brokers = ((_a = options.brokers) == null ? void 0 : _a.length) ? options.brokers : DEFAULT_BROKERS;
      this.awayAfterMs = (_b = options.awayAfterMs) != null ? _b : 6e4;
      this.missingAfterMs = (_c = options.missingAfterMs) != null ? _c : 6e3;
      this.timing = { ...DEFAULT_TIMING, ...options.timing };
      this.store = new RoomStore((_d = options.storage) != null ? _d : defaultStore(), game.id, this.code);
      for (const ev of this.store.loadEvents()) this.addLocal(ev);
      this.me = this.store.getMe();
      this.derived = derive(game, this.events.values());
      if (this.derived.created) this.foundValue = "found";
      this.refreshView();
    }
    // ---------------------------------------------------------------- leitura
    /** Estado atual (referência estável até a próxima mudança: serve para useSyncExternalStore). */
    get current() {
      return this.view;
    }
    get state() {
      return this.derived.state;
    }
    get roster() {
      return this.derived.roster;
    }
    get playerId() {
      return this.me;
    }
    get status() {
      return this.statusValue;
    }
    get found() {
      return this.foundValue;
    }
    isOnline(playerId) {
      return this.onlineIds.has(playerId);
    }
    /**
     * Quando este aparelho ouviu esse jogador na sala pela última vez (hora daqui), ou null. Diferente de
     * `online`, não conta quem só não deu tempo de sumir (ex.: logo depois de a tela ser desbloqueada).
     */
    heardFrom(playerId) {
      var _a;
      return (_a = this.heard.get(playerId)) != null ? _a : null;
    }
    /** Há quanto tempo não temos sinal desse jogador (ms), ou null se está online. */
    silentFor(playerId) {
      var _a;
      if (this.onlineIds.has(playerId)) return null;
      const seen = (_a = this.lastSeen.get(playerId)) != null ? _a : this.startedAt;
      return Date.now() - seen;
    }
    // ---------------------------------------------------------------- ações
    /** Cria a sala (com as opções do jogo) e entra nela. */
    create(name, options = {}) {
      var _a;
      if (this.derived.created) throw new SalaError("Essa sala j\xE1 existe.", "exists");
      const pid = (_a = this.me) != null ? _a : newId();
      const data = { options };
      if (typeof this.game.version === "number") data.version = this.game.version;
      this.commit(this.makeEvent(SYSTEM.create, data, pid));
      return this.join(name, pid);
    }
    /**
     * Entra na sala com um nome. Se o nome já é de alguém, lança SalaError com code 'name_taken'
     * e `player`: provavelmente é a mesma pessoa em outro aparelho — ofereça `claim(player.id)`.
     */
    join(name, playerId) {
      var _a;
      if (!this.derived.created) throw new SalaError("Sala n\xE3o encontrada. Confira o c\xF3digo.", "missing");
      const clean = cleanName(name);
      if (!clean) throw new SalaError("Escreva seu nome.", "name");
      const pid = (_a = playerId != null ? playerId : this.me) != null ? _a : newId();
      const current = this.roster.get(pid);
      if (current && !current.left) {
        this.setMe(pid);
        return pid;
      }
      const clash = this.roster.byName(clean);
      if (clash && clash.id !== pid) throw new SalaError(`J\xE1 tem algu\xE9m chamado ${clash.name} na sala.`, "name_taken", clash);
      const previous = this.me;
      this.me = pid;
      try {
        this.commit(this.makeEvent(SYSTEM.join, { name: clean }, pid));
      } catch (e) {
        this.me = previous;
        this.refreshView();
        throw e;
      }
      rememberName(clean, this.store.store);
      this.setMe(pid);
      this.hereNow();
      return pid;
    }
    /** "Sou eu": continua como um jogador que já está na sala (outro aparelho, aba anônima...). */
    claim(playerId) {
      const p = this.roster.get(playerId);
      if (!p) throw new SalaError("Jogador n\xE3o encontrado.", "missing_player");
      const previous = this.me;
      this.me = playerId;
      try {
        if (p.left) {
          this.commit(this.makeEvent(SYSTEM.join, { name: p.name }, playerId));
        } else if (p.away) {
          this.commit(this.makeEvent(SYSTEM.back, {}, playerId));
        }
      } catch (e) {
        this.me = previous;
        this.refreshView();
        throw e;
      }
      this.setMe(playerId);
      this.hereNow();
      return playerId;
    }
    rename(name) {
      this.commit(this.makeEvent(SYSTEM.rename, { name }, this.requireMe()));
    }
    /** Ação do jogo. Lança SalaError (com a mensagem do jogo) se as regras recusarem. */
    act(type, data) {
      if (type.startsWith("$")) throw new SalaError("Tipo de evento reservado.", "reserved");
      return this.commit(this.makeEvent(type, data, this.requireMe()));
    }
    /** Marca alguém como ausente agora (ex.: botão "pular Fulano"). */
    markAway(playerId) {
      this.commit(this.makeEvent(SYSTEM.away, { player: playerId }, this.requireMe()));
    }
    /**
     * Voto para tirar alguém da mesa (ou desfazer o voto com `yes = false`). A pessoa sai quando
     * metade de quem está na mesa vota (pelo menos duas pessoas; ver `kickVotesNeeded`).
     * Devolve true se esse voto tirou a pessoa.
     */
    voteKick(playerId, yes = true) {
      var _a;
      this.commit(this.makeEvent(SYSTEM.kick, { player: playerId, vote: yes }, this.requireMe()));
      return !!((_a = this.roster.get(playerId)) == null ? void 0 : _a.kicked);
    }
    /** Quantos votos alguém tem para sair, quantos precisa e se eu já votei. */
    kickStatus(playerId) {
      var _a;
      const voters = (_a = this.derived.kickVotes.get(playerId)) != null ? _a : [];
      const eligible = this.roster.present().filter((p) => p.id !== playerId);
      return {
        votes: eligible.filter((p) => voters.includes(p.id)).length,
        needed: kickVotesNeeded(eligible.length),
        mine: !!this.me && voters.includes(this.me)
      };
    }
    /**
     * Passa a organização da sala para outra pessoa (só quem organiza, e só com conexão: guardada para
     * depois, ela entraria no log antes do que os outros fizeram nesse meio tempo, e desfaria).
     */
    passHost(playerId) {
      if (this.statusValue !== "online") throw new SalaError("Sem conex\xE3o. Tente de novo quando voltar.", "offline");
      this.commit(this.makeEvent(SYSTEM.host, { player: playerId }, this.requireMe()));
    }
    /**
     * Leva a mesa para outro jogo (só quem organiza). Todos os aparelhos recebem `RoomView.goto`; quem
     * estava com a tela bloqueada recebe ao voltar. `code` é a sala nova, vazio se for num celular só.
     */
    goTo(game, code = "") {
      this.commit(this.makeEvent(SYSTEM.goto, { game, code }, this.requireMe()));
      return this.derived.goto;
    }
    /** Espera pelo menos `ms` antes de dizer que a sala não existe (ex.: quem vai criá-la está chegando). */
    waitAtLeast(ms) {
      this.missingAfterMs = Math.max(this.missingAfterMs, ms);
    }
    /** Desiste da troca de jogo. */
    cancelGoTo() {
      if (this.derived.goto) this.commit(this.makeEvent(SYSTEM.goto, {}, this.requireMe()));
    }
    /** Sai da sala: os outros deixam de esperar por mim e este aparelho esquece quem eu era. */
    leave() {
      const me = this.me;
      if (me && this.roster.get(me) && !this.roster.get(me).left) {
        this.commit(this.makeEvent(SYSTEM.leave, { player: me }, me));
      }
      if (me) void this.broadcast({ t: "bye", from: this.clientId, pid: me });
      this.setMe(null);
    }
    // ---------------------------------------------------------------- ciclo de vida
    /**
     * Conecta. Rejeita se o navegador não tem criptografia (página fora de https/localhost): a sala
     * nunca seria encontrada, então avise a pessoa em vez de ficar "procurando" para sempre.
     */
    async start() {
      if (this.closed || this.links.length || this.starting) return;
      if (!cryptoAvailable()) {
        throw new SalaError("Este navegador n\xE3o consegue abrir salas aqui (a p\xE1gina precisa estar em https).", "no_crypto");
      }
      this.starting = true;
      this.startedAt = this.listeningSince = this.lastTickAt = Date.now();
      try {
        this.key = await roomKey(this.game.id, this.code);
        const base = await roomTopic(this.game.id, this.code);
        if (this.closed) return;
        this.topicMsg = base + "/m";
        this.topicSnap = base + "/s";
      } finally {
        this.starting = false;
      }
      this.links = this.brokers.map((url) => {
        const link = {
          snapshotIds: /* @__PURE__ */ new Set(),
          snapshotSeen: false,
          onlineSince: 0,
          recent: /* @__PURE__ */ new Map(),
          mqtt: void 0
        };
        link.mqtt = new MqttLink(url, [this.topicMsg, this.topicSnap], {
          onOnline: () => this.handleOnline(link),
          onMessage: (topic, payload) => void this.handleMessage(link, topic, payload),
          onStatus: (s) => this.handleLinkStatus(link, s)
        });
        return link;
      });
      this.links.forEach((l) => l.mqtt.start());
      this.tickTimer = setInterval(() => this.tick(), this.timing.tickMs);
      if (hasWindow) {
        document.addEventListener("visibilitychange", this.handleWake);
        window.addEventListener("online", this.handleWake);
        window.addEventListener("focus", this.handleWake);
        window.addEventListener("pageshow", this.handleWake);
        window.addEventListener("pagehide", this.handleHide);
      }
    }
    /** Desconecta (a sala continua existindo; dá para abrir de novo depois). */
    close() {
      if (this.closed) return;
      this.closed = true;
      if (this.me && this.roster.get(this.me)) void this.broadcast({ t: "bye", from: this.clientId, pid: this.me });
      this.flush();
      clearInterval(this.tickTimer);
      clearTimeout(this.snapTimer);
      clearTimeout(this.saveTimer);
      clearTimeout(this.foundTimer);
      const links = this.links;
      this.links = [];
      void this.publishSnapshots(links, true);
      setTimeout(() => links.forEach((l) => l.mqtt.stop()), 300);
      if (hasWindow) {
        document.removeEventListener("visibilitychange", this.handleWake);
        window.removeEventListener("online", this.handleWake);
        window.removeEventListener("focus", this.handleWake);
        window.removeEventListener("pageshow", this.handleWake);
        window.removeEventListener("pagehide", this.handleHide);
      }
      this.listeners.clear();
    }
    // ---------------------------------------------------------------- internos: log
    requireMe() {
      const p = this.roster.get(this.me);
      if (!this.me || !p || p.left) throw new SalaError("Entre na sala primeiro.", "not_joined");
      return this.me;
    }
    setMe(pid) {
      var _a, _b;
      this.me = pid;
      if (pid) this.removed = null;
      this.store.setMe(pid, pid ? (_b = (_a = this.roster.get(pid)) == null ? void 0 : _a.name) != null ? _b : null : null);
      this.refreshPresence(false);
      this.changed();
    }
    makeEvent(type, data, by) {
      const ts = Math.max(Date.now(), this.maxTs + 1);
      const ev = { id: newId(), ts, by, type };
      if (data !== void 0) ev.data = data;
      return ev;
    }
    /** Aplica um evento meu: se as regras recusarem, não vai para o log nem para a rede. */
    commit(ev) {
      var _a;
      const trial = derive(this.game, [...this.events.values(), ev]);
      const why = trial.rejected.get(ev.id);
      if (why !== void 0) {
        const clash = ev.type === SYSTEM.join ? this.roster.byName(cleanName((_a = ev.data) == null ? void 0 : _a.name)) : void 0;
        throw new SalaError(why, trial.rejectedCodes.get(ev.id), clash);
      }
      this.addLocal(ev);
      this.setDerived(trial, false);
      this.flush();
      void this.broadcast({ t: "ev", from: this.clientId, events: [ev] });
      this.scheduleSnapshot(400);
      return ev;
    }
    addLocal(ev) {
      if (this.events.has(ev.id)) return false;
      this.events.set(ev.id, ev);
      if (ev.ts > this.maxTs) this.maxTs = ev.ts;
      return true;
    }
    merge(incoming) {
      let changed = false;
      for (const ev of incoming) changed = this.addLocal(ev) || changed;
      if (changed) {
        this.setDerived(derive(this.game, this.events.values()), true);
        this.scheduleSave();
      }
      return changed;
    }
    setDerived(d, fromNetwork) {
      this.derived = d;
      if (d.created && this.foundValue !== "found") {
        if (!fromNetwork) this.foundValue = "found";
        else if (!this.foundTimer) {
          this.foundTimer = setTimeout(() => {
            if (this.closed) return;
            this.foundValue = "found";
            this.changed();
          }, FOUND_SETTLE_MS);
        }
      }
      if (this.me) {
        const p = d.roster.get(this.me);
        if (p && p.left) {
          this.removed = p.kicked ? "kicked" : "left";
          this.me = null;
          this.store.setMe(null, null);
        } else if (p) this.store.touch(this.me, p.name);
        else if ([...d.rejected.keys()].some((id) => {
          var _a, _b;
          return ((_a = this.events.get(id)) == null ? void 0 : _a.by) === this.me && ((_b = this.events.get(id)) == null ? void 0 : _b.type) === SYSTEM.join;
        })) {
          this.me = null;
          this.store.setMe(null, null);
        }
      }
      this.refreshPresence(false);
      this.refreshView();
      this.emit();
      this.maybeComeBack();
    }
    refreshView() {
      var _a;
      const roster = this.derived.roster;
      const player = roster.get(this.me);
      this.view = {
        code: this.code,
        state: this.derived.state,
        roster,
        players: roster.active(),
        me: this.me,
        player: player && !player.left ? player : null,
        host: (_a = roster.host()) != null ? _a : null,
        status: this.statusValue,
        found: this.foundValue,
        online: this.onlineIds,
        removed: this.removed,
        goto: this.derived.goto,
        hostPass: this.derived.hostPass,
        outdated: typeof this.game.version === "number" && this.derived.version !== null && this.derived.version !== this.game.version
      };
    }
    emit() {
      for (const l of [...this.listeners]) {
        try {
          l();
        } catch (e) {
          console.error(e);
        }
      }
    }
    changed() {
      this.refreshView();
      this.emit();
    }
    // ---------------------------------------------------------------- internos: rede
    handleLinkStatus(link, s) {
      if (s !== "online") link.onlineSince = 0;
      const statuses = this.links.map((l) => l.mqtt.status);
      const offlineHint = hasWindow && typeof navigator !== "undefined" && navigator.onLine === false;
      const next = statuses.includes("online") ? "online" : statuses.includes("connecting") && !offlineHint ? "connecting" : "offline";
      if (next !== this.statusValue) {
        this.statusValue = next;
        this.refreshPresence(true);
        this.changed();
        this.maybeComeBack();
      }
    }
    handleOnline(link) {
      link.onlineSince = Date.now();
      link.snapshotIds = /* @__PURE__ */ new Set();
      link.snapshotSeen = false;
      this.handleLinkStatus(link, "online");
      void this.sendTo(link, { t: "hello", from: this.clientId, have: [...this.events.keys()] });
      void this.sendTo(link, { t: "who", from: this.clientId });
      this.hereNow();
      this.scheduleSnapshot(3e3 + Math.random() * 1500);
    }
    async handleMessage(link, topic, payload) {
      if (!this.key || payload.byteLength === 0) return;
      const msg = await unseal(this.key, payload);
      if (!msg || typeof msg !== "object" || this.closed) return;
      if (msg.t === "ev" && Array.isArray(msg.events)) {
        const valid = msg.events.filter(isValidEvent);
        if (topic === this.topicSnap) {
          link.snapshotIds = new Set(valid.map((e) => e.id));
          link.snapshotSeen = true;
        } else {
          const now = Date.now();
          for (const e of valid) link.recent.set(e.id, now);
        }
        if (msg.from === this.clientId) return;
        const changed = this.merge(valid);
        if (changed || topic === this.topicSnap) this.scheduleSnapshot(1500 + Math.random() * 2500);
        return;
      }
      if (msg.from === this.clientId) return;
      if (msg.t === "here" && typeof msg.pid === "string") {
        this.lastSeen.set(msg.pid, Date.now());
        this.heard.set(msg.pid, Date.now());
        this.refreshPresence(true);
        return;
      }
      if (msg.t === "bye" && typeof msg.pid === "string") {
        this.lastSeen.set(msg.pid, Date.now() - this.timing.hereTtlMs - 1);
        this.heard.delete(msg.pid);
        this.refreshPresence(true);
        return;
      }
      if (msg.t === "who") {
        if (this.myPlayerActive()) setTimeout(() => !this.closed && this.hereNow(), Math.random() * 600);
        return;
      }
      if (msg.t === "hello" && Array.isArray(msg.have)) {
        const theirs = new Set(msg.have);
        const askedAt = Date.now();
        if ([...this.events.keys()].some((id) => !theirs.has(id))) {
          setTimeout(() => {
            if (this.closed) return;
            const missing = [...this.events.values()].filter(
              (e) => {
                var _a;
                return !theirs.has(e.id) && !(((_a = link.recent.get(e.id)) != null ? _a : 0) >= askedAt);
              }
            );
            this.sendEvents(link, missing);
          }, 150 + Math.random() * 1200);
        }
        if (msg.have.some((id) => typeof id === "string" && !this.events.has(id)) && Date.now() - this.lastHelloAt > 3e3) {
          this.lastHelloAt = Date.now();
          void this.sendTo(link, { t: "hello", from: this.clientId, have: [...this.events.keys()] });
        }
      }
    }
    scheduleSnapshot(delay) {
      clearTimeout(this.snapTimer);
      this.snapTimer = setTimeout(() => void this.publishSnapshots(), delay);
    }
    async publishSnapshots(links = this.links, force = false) {
      if (!this.key || !this.events.size) return;
      const ids = [...this.events.keys()];
      const now = Date.now();
      const stale = links.filter((l) => l.mqtt.status === "online" && ids.some((id) => !l.snapshotIds.has(id)));
      const ready = (l) => force || l.snapshotSeen || now - l.onlineSince > SNAPSHOT_SETTLE_MS;
      const waiting = stale.filter((l) => !ready(l));
      if (waiting.length && links === this.links) {
        const wait = Math.max(...waiting.map((l) => SNAPSHOT_SETTLE_MS - (now - l.onlineSince)));
        this.scheduleSnapshot(wait + 100);
      }
      const outdated = stale.filter(ready);
      if (!outdated.length) return;
      const payload = await seal(this.key, { t: "ev", from: this.clientId, events: [...this.events.values()] });
      if (payload.byteLength > MAX_SNAPSHOT_BYTES) {
        console.warn(`salas: snapshot de ${Math.round(payload.byteLength / 1024)} KB grande demais; n\xE3o publicado.`);
        return;
      }
      for (const link of outdated) {
        if (link.mqtt.publish(this.topicSnap, payload, true)) link.snapshotIds = new Set(ids);
      }
    }
    /** Manda eventos em mensagens de tamanho limitado. */
    sendEvents(link, events) {
      for (let i = 0; i < events.length; i += EVENTS_PER_MESSAGE) {
        void this.sendTo(link, { t: "ev", from: this.clientId, events: events.slice(i, i + EVENTS_PER_MESSAGE) });
      }
    }
    async broadcast(msg) {
      if (!this.key) return;
      const links = this.links;
      const payload = await seal(this.key, msg);
      links.forEach((l) => l.mqtt.publish(this.topicMsg, payload));
    }
    async sendTo(link, msg) {
      if (!this.key) return;
      link.mqtt.publish(this.topicMsg, await seal(this.key, msg));
    }
    // ---------------------------------------------------------------- internos: presença
    myPlayerActive() {
      const p = this.roster.get(this.me);
      return !!p && !p.left;
    }
    hereNow() {
      if (!this.myPlayerActive() || !this.me) return;
      this.lastHere = Date.now();
      void this.broadcast({ t: "here", from: this.clientId, pid: this.me });
    }
    /** Recalcula quem está online; avisa se mudou. */
    refreshPresence(notify) {
      const now = Date.now();
      const ids = /* @__PURE__ */ new Set();
      for (const [pid, at] of this.lastSeen) if (now - at < this.timing.hereTtlMs) ids.add(pid);
      if (this.me && this.myPlayerActive() && this.statusValue === "online") ids.add(this.me);
      else if (this.me) ids.delete(this.me);
      const same = ids.size === this.onlineIds.size && [...ids].every((id) => this.onlineIds.has(id));
      if (same) return;
      this.onlineIds = ids;
      if (notify) this.changed();
    }
    tick() {
      if (this.closed) return;
      const now = Date.now();
      if (now - this.lastTickAt > this.timing.tickMs * 2 + 1e3) this.wokeUp();
      this.lastTickAt = now;
      if (now - this.lastHere >= this.timing.hereEveryMs) this.hereNow();
      this.refreshPresence(true);
      this.checkMissing();
      this.autoAway();
      this.maybeComeBack();
    }
    /**
     * Ninguém tem essa sala? Só conclui quando dá para confiar na resposta: dois brokers
     * conectados há um tempo, ou todos já responderam (conectados ou falharam), ou um só há muito
     * tempo. Não é definitivo: se a sala aparecer depois, `found` vira 'found'.
     */
    checkMissing() {
      if (this.foundValue !== "searching" || this.foundTimer) return;
      const now = Date.now();
      const ages = this.links.filter((l) => l.onlineSince).map((l) => now - l.onlineSince).sort((a, b) => b - a);
      if (!ages.length) return;
      const settled = this.links.every((l) => l.mqtt.status !== "connecting");
      const enough = ages.length >= 2 && ages[1] > this.missingAfterMs || settled && ages[0] > this.missingAfterMs || ages[0] > this.missingAfterMs * 3;
      if (enough) {
        this.foundValue = "missing";
        this.changed();
      }
    }
    /** Há quanto tempo este aparelho está conectado sem interrupção (0 se não está). */
    connectedFor() {
      const since = Math.min(...this.links.map((l) => l.onlineSince ? l.onlineSince : Infinity));
      return Number.isFinite(since) ? Date.now() - since : 0;
    }
    /**
     * Marca como ausente quem sumiu há muito tempo. Só um aparelho faz isso (o do jogador
     * participante mais antigo entre os online), e mesmo se dois fizerem, o segundo é ignorado.
     */
    autoAway() {
      var _a;
      if (!this.awayAfterMs || !this.me || this.statusValue !== "online") return;
      if (this.connectedFor() < Math.min(this.awayAfterMs, this.timing.hereEveryMs + 3e3)) return;
      const present = this.roster.present();
      if (!present.some((p) => p.id === this.me)) return;
      const leader = present.find((p) => this.onlineIds.has(p.id));
      if (!leader || leader.id !== this.me) return;
      const now = Date.now();
      for (const p of present) {
        if (p.id === this.me || this.onlineIds.has(p.id)) continue;
        const seen = Math.max((_a = this.lastSeen.get(p.id)) != null ? _a : 0, this.listeningSince, Math.min(p.joinedAt, now));
        if (now - seen > this.awayAfterMs) {
          try {
            this.markAway(p.id);
          } catch {
          }
        }
      }
    }
    /**
     * Eu estava marcado como ausente e estou de volta: aviso. Só com a tela à vista: uma aba em
     * segundo plano ainda conectada ficaria indo e voltando (e trocando quem organiza) sem parar.
     */
    maybeComeBack() {
      if (this.backPending || this.closed || !this.me || this.statusValue !== "online") return;
      if (hasWindow && document.visibilityState !== "visible") return;
      const p = this.roster.get(this.me);
      if (!p || p.left || !p.away) return;
      this.backPending = true;
      setTimeout(() => {
        this.backPending = false;
        if (this.closed) return;
        const still = this.roster.get(this.me);
        if (still && still.away && !still.left && this.statusValue === "online") {
          try {
            this.commit(this.makeEvent(SYSTEM.back, {}, still.id));
          } catch {
          }
        }
      }, 300);
    }
    /** Voltou a escutar: recomeça a contagem de presença e pergunta quem está e o que perdeu. */
    wokeUp() {
      this.listeningSince = Date.now();
      for (const l of this.links) {
        l.mqtt.nudge();
        if (l.mqtt.status === "online") {
          void this.sendTo(l, { t: "hello", from: this.clientId, have: [...this.events.keys()] });
          void this.sendTo(l, { t: "who", from: this.clientId });
        }
      }
      this.hereNow();
    }
    scheduleSave() {
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(this.flush, 250);
    }
  };
  function openRoom(game, code, options) {
    const room = new Room(game, code, options);
    void room.start();
    return room;
  }

  // lib/src/index.ts
  var VERSION = "1.2.0";
  return __toCommonJS(index_exports);
})();
if (typeof module !== "undefined" && module.exports) module.exports = Salas;
