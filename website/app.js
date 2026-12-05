(() => {
  const GITHUB_REPO = "beepony/hone";
  const DEFAULT_VERSION = "0.4.7";

  const RELEASE_FALLBACK = {
    version: DEFAULT_VERSION,
    tagName: `v${DEFAULT_VERSION}`,
    releaseUrl: `https://github.com/${GITHUB_REPO}/releases/latest`,
    assets: {
      macArm64: {
        name: `Hone-${DEFAULT_VERSION}-mac-arm64.dmg`,
        url: `https://github.com/${GITHUB_REPO}/releases/download/v${DEFAULT_VERSION}/Hone-${DEFAULT_VERSION}-mac-arm64.dmg`,
        sizeLabel: ""
      },
      macX64: {
        name: `Hone-${DEFAULT_VERSION}-mac-x64.dmg`,
        url: `https://github.com/${GITHUB_REPO}/releases/download/v${DEFAULT_VERSION}/Hone-${DEFAULT_VERSION}-mac-x64.dmg`,
        sizeLabel: ""
      },
      winX64: {
        name: `Hone-${DEFAULT_VERSION}-win-x64-setup.exe`,
        url: `https://github.com/${GITHUB_REPO}/releases/download/v${DEFAULT_VERSION}/Hone-${DEFAULT_VERSION}-win-x64-setup.exe`,
        sizeLabel: ""
      }
    }
  };

  const TONES = [
    { key: "natural", label: "Natural", zh: "自然地道", shortZh: "自然", shortcut: "1" },
    { key: "polite", label: "Polite", zh: "委婉礼貌", shortZh: "委婉", shortcut: "2" },
    { key: "formal", label: "Formal", zh: "正式专业", shortZh: "正式", shortcut: "3" },
    { key: "concise", label: "Concise", zh: "简明直接", shortZh: "简明", shortcut: "4" }
  ];

  const SCENARIOS = {
    notes: {
      sourceApp: "Notes",
      recommendedTone: "natural",
      originalText: "Do you ever feel we spend too much time to chase the future, and forget how to live in the present?",
      tags: ["中式直译", "语法与时态", "用词精准度"],
      oneLineTip: '修正 "spend time doing" 搭配，并用 "so ... that" 替代中式并列结构，语气更轻盈自然。',
      variants: {
        natural: {
          text: "Do you ever feel like we spend so much time chasing the future that we forget to live in the present?",
          shorter: "Ever feel we spend so much time chasing the future that we forget to live in the present?",
          softer: "Do you ever feel like we spend so much time chasing what's ahead that we forget to enjoy the present?",
          diffHtml:
            'Do you ever feel <span class="diff-add">like</span> we spend <span class="diff-del">too</span><span class="diff-add">so</span> much time <span class="diff-del">to chase</span><span class="diff-add">chasing</span> the future <span class="diff-del">, and</span><span class="diff-add">that we</span> forget <span class="diff-del">how</span> to live in the present?'
        },
        polite: {
          text: "Have you ever felt that we spend so much time pursuing the future that we overlook living in the present?",
          shorter: "Have you ever felt we spend too much time pursuing the future and overlook the present?",
          softer: "Sometimes I wonder if we spend so much time looking ahead that we forget to savor the present.",
          diffHtml:
            '<span class="diff-del">Do you ever feel</span><span class="diff-add">Have you ever felt that</span> we spend <span class="diff-del">too</span><span class="diff-add">so</span> much time <span class="diff-del">to chase</span><span class="diff-add">pursuing</span> the future <span class="diff-del">, and forget how to live</span><span class="diff-add">that we overlook living</span> in the present?'
        },
        formal: {
          text: "We often devote so much effort to pursuing the future that we neglect to live fully in the present.",
          shorter: "We often focus so much on the future that we neglect the present.",
          softer: "It is easy to devote so much effort to the future that we neglect living in the present.",
          diffHtml:
            '<span class="diff-del">Do you ever feel we spend too much time to chase</span><span class="diff-add">We often devote so much effort to pursuing</span> the future <span class="diff-del">, and forget how</span><span class="diff-add">that we neglect</span> to live <span class="diff-add">fully</span> in the present<span class="diff-del">?</span><span class="diff-add">.</span>'
        },
        concise: {
          text: "Ever feel we chase the future so hard we forget to live in the present?",
          shorter: "We chase the future so hard we forget the present.",
          softer: "Sometimes we chase the future so much we forget the present.",
          diffHtml:
            '<span class="diff-del">Do you ever feel we spend too much time to</span><span class="diff-add">Ever feel we</span> chase the future <span class="diff-del">, and</span><span class="diff-add">so hard we</span> forget <span class="diff-del">how</span> to live in the present?'
        }
      },
      details: [
        {
          category: "grammar",
          badge: "语法与时态",
          from: "spend ... time to chase",
          to: "spend ... time chasing",
          why: "spend time 后接动名词 doing，不接不定式 to do。"
        },
        {
          category: "structure",
          badge: "句式与结构",
          from: "too much ..., and forget",
          to: "so much ... that we forget",
          why: "用 so ... that 串联因果，比逗号并列更贴近母语节奏。"
        }
      ],
      pattern: "spend so much time [doing] that we forget to ...",
      translateOriginal:
        "We triggered a P1 Incident during tonight's Change Window and completed the Rollback within our 15-minute SLA.",
      translateHtml:
        '我们在今晚的 <span class="term-chip">Change Window</span> 内触发了 <span class="term-chip">P1 Incident</span>，并在 15 分钟 <span class="term-chip">SLA</span> 内完成了 <span class="term-chip">Rollback</span>。',
      summarizeOriginal:
        "Following yesterday's Q4 ERP sync, Europe Store Ops flagged a Friday promotional freeze overlap, and Infra noted a 12-minute schema lock. Proposal: move the Change Window to Tuesday 02:00 UTC, validate zero-downtime indexing by Friday noon, and circulate the updated Rollback runbook.",
      summarizeTldr: "Q4 ERP 升级拟改期至下周二 02:00 UTC，以避开大促封网并消除锁表风险。",
      summarizePoints: [
        "欧洲区 Store Ops 周五大促封网冲突",
        "Infra 验证无停机索引方案（截止周五中午）",
        "发布负责人同步新版 Rollback 手册"
      ]
    },
    teams: {
      sourceApp: "Microsoft Teams",
      recommendedTone: "natural",
      originalText: "Hi Alex, please help to check if the rollback is finished, thanks.",
      tags: ["中式直译", "用词与搭配"],
      oneLineTip: '用 "could you check" 替代中式直译 "please help to check"，并用 "is complete" 更贴合发布语境。',
      variants: {
        natural: {
          text: "Hi Alex, could you check if the rollback is complete? Thanks!",
          shorter: "Hi Alex, is the rollback complete? Thanks!",
          softer: "Hi Alex, when you have a moment, could you check if the rollback is complete? Appreciate it!",
          diffHtml:
            'Hi Alex, <span class="diff-del">please help to check</span><span class="diff-add">could you check</span> if the rollback <span class="diff-del">is finished, thanks.</span><span class="diff-add">is complete? Thanks!</span>'
        },
        polite: {
          text: "Hi Alex, would you mind checking whether the rollback has completed? Really appreciate it!",
          shorter: "Hi Alex, would you mind checking if the rollback is done? Thanks!",
          softer: "Hi Alex, sorry to nudge — could you let me know once the rollback is complete? Thank you!",
          diffHtml:
            'Hi Alex, <span class="diff-del">please help to check if</span><span class="diff-add">would you mind checking whether</span> the rollback <span class="diff-del">is finished, thanks.</span><span class="diff-add">has completed? Really appreciate it!</span>'
        },
        formal: {
          text: "Hi Alex, could you please confirm whether the rollback procedure has been completed? Thank you.",
          shorter: "Hi Alex, please confirm whether the rollback has been completed. Thank you.",
          softer: "Hi Alex, could you kindly confirm once the rollback procedure is complete? Many thanks.",
          diffHtml:
            'Hi Alex, <span class="diff-del">please help to check if</span><span class="diff-add">could you please confirm whether</span> the rollback <span class="diff-del">is finished, thanks.</span><span class="diff-add">procedure has been completed? Thank you.</span>'
        },
        concise: {
          text: "Hi Alex — quick check: is the rollback complete? Thanks.",
          shorter: "Hi Alex, rollback complete?",
          softer: "Hi Alex — quick check: has the rollback wrapped up? Thanks!",
          diffHtml:
            'Hi Alex<span class="diff-del">, please help to check if</span><span class="diff-add"> — quick check: is</span> the rollback <span class="diff-del">is finished, thanks.</span><span class="diff-add">complete? Thanks.</span>'
        }
      },
      details: [
        {
          category: "word",
          badge: "用词与搭配",
          from: "please help to check",
          to: "could you check",
          why: "母语同事在 Teams 里直接说 Could you check...，不说 help to do。"
        },
        {
          category: "word",
          badge: "用词与搭配",
          from: "is finished",
          to: "is complete",
          why: "形容 rollback / deployment 完成，用 is complete 更专业地道。"
        }
      ],
      pattern: "Could you check if [task/change] is complete?",
      translateOriginal:
        "Store Ops confirmed POS checkout is back to normal, and we will circulate the RCA tomorrow morning.",
      translateHtml:
        '<span class="term-chip">Store Ops</span> 已确认 <span class="term-chip">POS</span> 收银恢复正常，明早同步 <span class="term-chip">RCA</span>。',
      summarizeOriginal:
        "API timeout started at 14:05 UTC after feature flag rollout. Reverting the flag dropped error rate from 4.2% to 0.1%. Root cause: unindexed lookup in billing. Alice will add the index in PR #482; Bob will add P95 > 800ms alerting.",
      summarizeTldr: "回滚灰度开关后接口报错已由 4.2% 降至 0.1%，根因为账单查询缺索引。",
      summarizePoints: [
        "Alice：在 PR #482 补齐数据库索引",
        "Bob：新增 P95 > 800ms 延迟告警"
      ]
    },
    outlook: {
      sourceApp: "Microsoft Outlook",
      recommendedTone: "formal",
      originalText: "Because the change window is tight, so we suggest to postpone the ERP upgrade to next week.",
      tags: ["语法与时态", "中式直译", "句式与结构"],
      oneLineTip: '去掉 "Because...so..." 连用，改用 "Given..." 与 "recommend postponing"。',
      variants: {
        natural: {
          text: "Since the Change Window is pretty tight, we'd recommend pushing the ERP upgrade to next week.",
          shorter: "The Change Window is tight, so let's push the ERP upgrade to next week.",
          softer: "Since the Change Window is quite tight, it might be safer to move the ERP upgrade to next week.",
          diffHtml:
            '<span class="diff-del">Because</span><span class="diff-add">Since</span> the <span class="diff-del">change window</span><span class="diff-add">Change Window</span> is <span class="diff-add">pretty </span>tight, <span class="diff-del">so we suggest to postpone</span><span class="diff-add">we\'d recommend pushing</span> the ERP upgrade to next week.'
        },
        polite: {
          text: "Given how tight the Change Window is, would it work if we moved the ERP upgrade to next week?",
          shorter: "Given the tight Change Window, could we move the ERP upgrade to next week?",
          softer: "Given the tight Change Window, we were wondering if moving the ERP upgrade to next week works for everyone.",
          diffHtml:
            '<span class="diff-del">Because the change window is tight, so we suggest to postpone</span><span class="diff-add">Given how tight the Change Window is, would it work if we moved</span> the ERP upgrade to next week<span class="diff-del">.</span><span class="diff-add">?</span>'
        },
        formal: {
          text: "Given the tight Change Window, we recommend postponing the ERP upgrade to next week.",
          shorter: "Due to the tight Change Window, we recommend moving the ERP upgrade to next week.",
          softer: "Given the tight Change Window, we would kindly recommend postponing the ERP upgrade to next week.",
          diffHtml:
            '<span class="diff-del">Because the change window is tight, so</span><span class="diff-add">Given the tight Change Window,</span> we <span class="diff-del">suggest to postpone</span><span class="diff-add">recommend postponing</span> the ERP upgrade to next week.'
        },
        concise: {
          text: "Tight Change Window — recommending we postpone the ERP upgrade to next week.",
          shorter: "Recommend moving ERP upgrade to next week (tight Change Window).",
          softer: "Given the tight Change Window, recommending we shift the ERP upgrade to next week.",
          diffHtml:
            '<span class="diff-del">Because the change window is tight, so we suggest to postpone</span><span class="diff-add">Tight Change Window — recommending we postpone</span> the ERP upgrade to next week.'
        }
      },
      details: [
        {
          category: "grammar",
          badge: "语法与时态",
          from: "Because ..., so ...",
          to: "Given the tight Change Window,",
          why: "英语中 because 与 so 不能同句连用，Given + 名词短语更干练。"
        },
        {
          category: "grammar",
          badge: "语法与时态",
          from: "suggest to postpone",
          to: "recommend postponing",
          why: "suggest / recommend 后接动名词（-ing），不接 to do。"
        }
      ],
      pattern: "Given [constraint], we recommend [verb-ing] ...",
      translateOriginal:
        "Please align with regional stakeholders before locking the Change Window to stay within our quarterly uptime SLA.",
      translateHtml:
        '锁定 <span class="term-chip">Change Window</span> 前请先与各区干系人对齐，确保满足季度 <span class="term-chip">SLA</span>。',
      summarizeOriginal:
        "Leadership requested a readiness checkpoint before Q4 ERP cutover. Finance requires invoice pause < 30 min; Store Ops needs an offline POS fallback checklist. Upload sign-offs by Wednesday 18:00.",
      summarizeTldr: "周三 18:00 前完成 Q4 ERP 切换就绪签核上传。",
      summarizePoints: [
        "财务确认发票对账中断不超过 30 分钟",
        "Store Ops 提供离线 POS 回退清单"
      ]
    }
  };

  const state = {
    scenario: "notes",
    mode: "polish",
    tone: "natural",
    tweak: null,
    showDiff: true,
    showExplainDetails: false,
    privacyNoSave: false,
    savedKeys: new Set(),
    corpusFilter: "all",
    release: JSON.parse(JSON.stringify(RELEASE_FALLBACK)),
    detectedPlatform: "macArm64"
  };

  const CORPUS_SAMPLES = [
    {
      type: "polish",
      typeLabel: "润色",
      tone: "Natural",
      app: "Teams",
      time: "14:22",
      starred: true,
      html: 'Hi Alex, <span class="diff-del">please help to check</span><span class="diff-add">could you check</span> if the rollback <span class="diff-del">is finished</span><span class="diff-add">is complete</span>?',
      tip: '用 "could you check" 替代中式直译 "please help to check"'
    },
    {
      type: "polish",
      typeLabel: "润色",
      tone: "Formal",
      app: "Outlook",
      time: "11:05",
      starred: true,
      html: '<span class="diff-del">Because ..., so</span><span class="diff-add">Given the tight Change Window,</span> we <span class="diff-del">suggest to postpone</span><span class="diff-add">recommend postponing</span> the upgrade.',
      tip: '去掉 "Because...so..." 连用，改用 "Given..." + "recommend doing"'
    },
    {
      type: "translate",
      typeLabel: "翻译",
      tone: "术语保留",
      app: "Slack",
      time: "昨天",
      starred: false,
      html: '已在 15 分钟 <span class="term-chip">SLA</span> 内完成 <span class="term-chip">Rollback</span>，明早同步 <span class="term-chip">RCA</span>。',
      tip: "术语白名单生效：SLA / Rollback / RCA 原样保留"
    },
    {
      type: "summarize",
      typeLabel: "总结",
      tone: "TL;DR",
      app: "Outlook",
      time: "昨天",
      starred: true,
      html: "结论：Q4 ERP 升级改期至下周二 02:00 UTC；Infra 周五中午前验证无停机索引。",
      tip: "提炼 1 条结论 + 2 项 Action Items"
    }
  ];

  let toastTimer = null;

  function showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 2400);
  }

  function triggerPeck(buttonEl) {
    const birdGroup = buttonEl.querySelector(".woodpecker-group");
    if (!birdGroup) return;
    birdGroup.classList.remove("woodpecker-bird-peck");
    void birdGroup.getBoundingClientRect();
    birdGroup.classList.add("woodpecker-bird-peck");
  }

  async function detectPlatform() {
    const ua = navigator.userAgent || "";
    const platform = (navigator.platform || "").toLowerCase();
    if (platform.includes("win") || ua.includes("Windows")) {
      return "winX64";
    }
    if (platform.includes("mac") || ua.includes("Mac OS X")) {
      try {
        if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
          const hints = await navigator.userAgentData.getHighEntropyValues(["architecture"]);
          if (hints.architecture && hints.architecture.toLowerCase().includes("x86")) {
            return "macX64";
          }
        }
      } catch (_err) {
        // Default Apple Silicon
      }
      return "macArm64";
    }
    return "macArm64";
  }

  function formatBytes(bytes) {
    if (!bytes || typeof bytes !== "number") return "";
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function normalizeVersion(raw) {
    return String(raw || "").trim().replace(/^v/i, "");
  }

  function compareSemver(a, b) {
    const pa = normalizeVersion(a)
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
    const pb = normalizeVersion(b)
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length, 3);
    for (let idx = 0; idx < len; idx += 1) {
      const diff = (pa[idx] || 0) - (pb[idx] || 0);
      if (diff !== 0) return diff;
    }
    return 0;
  }

  function shouldApplyRelease(candidate, current) {
    if (!candidate || !candidate.version) return false;
    const cmp = compareSemver(candidate.version, current.version);
    if (cmp > 0) return true;
    if (cmp < 0) return false;
    const currentSizedCount = Object.values(current.assets || {}).filter((a) => Boolean(a && a.sizeLabel)).length;
    const candidateSizedCount = Object.values(candidate.assets || {}).filter((a) => Boolean(a && a.sizeLabel)).length;
    return candidateSizedCount > currentSizedCount;
  }

  function pickAssetsFromRelease(releaseData) {
    const version = (releaseData.tag_name || DEFAULT_VERSION).replace(/^v/i, "");
    const tagName = releaseData.tag_name || `v${version}`;
    const assets = Array.isArray(releaseData.assets) ? releaseData.assets : [];

    const findAsset = (matcher, fallbackName) => {
      const hit = assets.find((item) => matcher((item.name || "").toLowerCase()));
      if (hit) {
        return {
          name: hit.name,
          url: hit.browser_download_url,
          sizeLabel: formatBytes(hit.size)
        };
      }
      return {
        name: fallbackName,
        url: `https://github.com/${GITHUB_REPO}/releases/download/${encodeURIComponent(tagName)}/${encodeURIComponent(fallbackName)}`,
        sizeLabel: ""
      };
    };

    return {
      version,
      tagName,
      releaseUrl: releaseData.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`,
      assets: {
        macArm64: findAsset(
          (name) => name.endsWith("mac-arm64.dmg") || (name.endsWith(".dmg") && name.includes("arm64")),
          `Hone-${version}-mac-arm64.dmg`
        ),
        macX64: findAsset(
          (name) => name.endsWith("mac-x64.dmg") || (name.endsWith(".dmg") && name.includes("x64")),
          `Hone-${version}-mac-x64.dmg`
        ),
        winX64: findAsset(
          (name) => name.endsWith(".exe"),
          `Hone-${version}-win-x64-setup.exe`
        )
      }
    };
  }

  function renderDownloadUI() {
    const rel = state.release;
    const plat = state.detectedPlatform;
    const isWin = plat === "winX64";

    document.querySelectorAll("[data-version-text]").forEach((el) => {
      el.textContent = `v${rel.version}`;
    });

    document.querySelectorAll("[data-shortcut-polish]").forEach((el) => {
      el.innerHTML = isWin
        ? '<span class="kbd-cap">Ctrl</span><span class="kbd-cap">Shift</span><span class="kbd-cap">R</span>'
        : '<span class="kbd-cap">⌘</span><span class="kbd-cap">⇧</span><span class="kbd-cap">R</span>';
    });

    document.querySelectorAll("[data-shortcut-summary]").forEach((el) => {
      el.innerHTML = isWin
        ? '<span class="kbd-cap">Ctrl</span><span class="kbd-cap">Shift</span><span class="kbd-cap">T</span>'
        : '<span class="kbd-cap">⌘</span><span class="kbd-cap">⇧</span><span class="kbd-cap">T</span>';
    });

    const primaryLabelMap = {
      macArm64: `下载 macOS 版`,
      macX64: `下载 macOS (Intel)`,
      winX64: `下载 Windows 版`
    };

    const heroBtn = document.getElementById("heroDownloadBtn");
    const heroBtnLabel = document.getElementById("heroDownloadLabel");
    if (heroBtn && heroBtnLabel) {
      heroBtn.href = rel.assets[plat].url;
      heroBtn.dataset.assetName = rel.assets[plat].name;
      heroBtnLabel.textContent = primaryLabelMap[plat];
    }

    const navBtn = document.getElementById("navDownloadBtn");
    if (navBtn) {
      navBtn.href = rel.assets[plat].url;
      navBtn.dataset.assetName = rel.assets[plat].name;
    }

    ["macArm64", "macX64", "winX64"].forEach((key) => {
      const card = document.querySelector(`[data-dl-card="${key}"]`);
      const link = document.querySelector(`[data-dl-link="${key}"]`);
      const fileEl = document.querySelector(`[data-dl-file="${key}"]`);
      const meta = rel.assets[key];
      if (card) card.classList.toggle("recommended", key === plat);
      if (link && meta) {
        link.href = meta.url;
        link.dataset.assetName = meta.name;
      }
      if (fileEl && meta) {
        const sizeSuffix = meta.sizeLabel ? ` · ${meta.sizeLabel}` : "";
        fileEl.textContent = `${meta.name}${sizeSuffix}`;
      }
    });

    document.querySelectorAll("[data-release-url]").forEach((el) => {
      el.href = rel.releaseUrl;
    });
  }

  async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 5000) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch (_err) {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function fetchLatestRelease() {
    const [localData, apiData] = await Promise.all([
      fetchJsonWithTimeout("./latest.json", { cache: "no-store" }, 4000),
      fetchJsonWithTimeout(
        `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
        {
          cache: "no-store",
          headers: { Accept: "application/vnd.github+json" }
        },
        6000
      )
    ]);

    for (const data of [localData, apiData]) {
      if (data && data.tag_name) {
        const parsed = pickAssetsFromRelease(data);
        if (shouldApplyRelease(parsed, state.release)) {
          state.release = parsed;
          renderDownloadUI();
        }
      }
    }
  }

  function getActivePolishText(sc) {
    const variant = sc.variants[state.tone];
    if (state.tweak === "shorter") return variant.shorter;
    if (state.tweak === "softer") return variant.softer;
    return variant.text;
  }

  function renderDemo() {
    const sc = SCENARIOS[state.scenario];
    const body = document.getElementById("demoBody");
    const sourceBadge = document.getElementById("demoSourceApp");
    const privacyBtn = document.getElementById("demoPrivacyBtn");
    if (!body || !sc) return;

    if (sourceBadge) {
      sourceBadge.innerHTML = `<span class="source-dot"></span><span>${sc.sourceApp}</span>`;
    }
    if (privacyBtn) {
      privacyBtn.classList.toggle("active", state.privacyNoSave);
      privacyBtn.textContent = state.privacyNoSave ? "隐私 · 不记录" : "隐私";
    }

    document.querySelectorAll("[data-scenario]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.scenario === state.scenario);
    });
    document.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === state.mode);
    });

    if (state.mode === "polish") {
      const currentTone = TONES.find((t) => t.key === state.tone) || TONES[0];
      const variant = sc.variants[state.tone];
      const activeText = getActivePolishText(sc);
      const saveKey = `${state.scenario}:${state.tone}:${state.tweak || "base"}`;
      const isSaved = state.savedKeys.has(saveKey);
      const canShowDiff = state.showDiff && !state.tweak;

      const toneButtonsHtml = TONES.map((tone) => {
        const isActive = tone.key === state.tone;
        const isRec = tone.key === sc.recommendedTone;
        return `
          <button type="button" class="tone-btn ${isActive ? "active" : ""}" data-tone="${tone.key}">
            <span class="tone-btn-text">
              <span class="tone-en">${tone.label}</span>
              <span class="tone-zh">${tone.shortZh}</span>
              ${isRec ? '<span class="tone-rec-dot" title="推荐口吻"></span>' : ""}
            </span>
            <span class="kbd-cap">${tone.shortcut}</span>
          </button>
        `;
      }).join("");

      const detailsHtml = state.showExplainDetails
        ? `
          <div class="explain-details fade-in">
            ${sc.details
              .map(
                (item) => `
              <div>
                <div class="explain-item-top">
                  <span class="cat-badge cat-${item.category}">${item.badge}</span>
                  <span class="diff-del">${item.from}</span>
                  <span>→</span>
                  <span class="diff-add">${item.to}</span>
                </div>
                <p class="explain-why">${item.why}</p>
              </div>
            `
              )
              .join("")}
            <div class="reusable-pattern">${sc.pattern}</div>
          </div>
        `
        : "";

      body.innerHTML = `
        <div class="source-box">
          <div class="source-box-header">
            <span class="source-box-label">原文草稿</span>
            <span class="source-box-label">按 1–4 瞬切口吻</span>
          </div>
          <p class="source-box-text">${sc.originalText}</p>
        </div>

        <div class="tone-grid" role="tablist" aria-label="口吻选择">
          ${toneButtonsHtml}
        </div>

        <div class="result-card apple-card fade-in">
          <div class="result-header">
            <span class="result-tone-title">
              <span>${currentTone.label} · ${currentTone.zh}</span>
              ${state.tweak === "shorter" ? '<span class="result-tone-tag">更短一点</span>' : ""}
              ${state.tweak === "softer" ? '<span class="result-tone-tag">更委婉一点</span>' : ""}
            </span>
            <button type="button" class="diff-toggle-btn ${canShowDiff ? "active" : ""}" id="toggleDiffBtn">
              <span>对比差异</span>
            </button>
          </div>
          <p class="result-text">${canShowDiff ? variant.diffHtml : activeText}</p>
          <div class="result-footer">
            <div class="tweak-group">
              <span class="tweak-label">二次微调</span>
              <button type="button" class="tweak-pill ${state.tweak === "shorter" ? "active" : ""}" data-tweak="shorter">更短一点</button>
              <button type="button" class="tweak-pill ${state.tweak === "softer" ? "active" : ""}" data-tweak="softer">更委婉一点</button>
            </div>
            <div class="result-actions">
              <button type="button" class="action-chip ${isSaved ? "saved" : ""}" id="saveCorpusBtn">
                ${isSaved ? "✓ 已入语料库" : "加入语料库"}
              </button>
              <button type="button" class="action-chip" id="copyResultBtn">复制</button>
              <button type="button" class="action-primary" id="replaceResultBtn">替换原文 ↵</button>
            </div>
          </div>
        </div>

        <div class="explain-summary-bar">
          <div class="explain-summary-top">
            <div class="explain-summary-left">
              <span>润色解析</span>
              ${sc.tags.map((tag) => `<span class="explain-mini-tag">${tag}</span>`).join("")}
            </div>
            <button type="button" class="explain-detail-btn" id="toggleExplainBtn">
              ${state.showExplainDetails ? "收起解析" : "润色分析和解释"}
            </button>
          </div>
          <p class="explain-one-line">${sc.oneLineTip}</p>
          ${detailsHtml}
        </div>
      `;
    } else if (state.mode === "summarize") {
      body.innerHTML = `
        <div class="source-box">
          <div class="source-box-header">
            <span class="source-box-label">原文内容</span>
            <span class="source-box-label">快捷键 ⌘⇧T</span>
          </div>
          <p class="source-box-text">${sc.summarizeOriginal}</p>
        </div>

        <div class="result-card apple-card fade-in">
          <div class="result-header">
            <span class="result-tone-title">
              <span>TL;DR · 要点与待办</span>
            </span>
          </div>
          <div class="summary-tldr">${sc.summarizeTldr}</div>
          <ul class="summary-list">
            ${sc.summarizePoints.map((point) => `<li>${point}</li>`).join("")}
          </ul>
          <div class="result-footer">
            <span class="tweak-label">保留专业术语</span>
            <div class="result-actions">
              <button type="button" class="action-chip" id="copyResultBtn">复制</button>
            </div>
          </div>
        </div>
      `;
    } else {
      body.innerHTML = `
        <div class="source-box">
          <div class="source-box-header">
            <span class="source-box-label">原文内容</span>
            <span class="source-box-label">术语白名单已生效</span>
          </div>
          <p class="source-box-text">${sc.translateOriginal}</p>
        </div>

        <div class="result-card apple-card fade-in">
          <div class="result-header">
            <span class="result-tone-title">
              <span>英文 → 职场中文</span>
              <span class="result-tone-tag">保留专有术语</span>
            </span>
          </div>
          <p class="result-text">${sc.translateHtml}</p>
          <div class="result-footer">
            <span class="tweak-label">支持自定义术语表</span>
            <div class="result-actions">
              <button type="button" class="action-chip" id="copyResultBtn">复制</button>
            </div>
          </div>
        </div>
      `;
    }

    bindDemoInnerEvents(sc);
  }

  function bindDemoInnerEvents(sc) {
    document.querySelectorAll("[data-tone]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tone = btn.dataset.tone;
        state.tweak = null;
        renderDemo();
      });
    });

    const diffBtn = document.getElementById("toggleDiffBtn");
    if (diffBtn) {
      diffBtn.addEventListener("click", () => {
        state.tweak = null;
        state.showDiff = !state.showDiff;
        renderDemo();
      });
    }

    document.querySelectorAll("[data-tweak]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextTweak = btn.dataset.tweak;
        state.tweak = state.tweak === nextTweak ? null : nextTweak;
        state.showDiff = false;
        renderDemo();
      });
    });

    const explainBtn = document.getElementById("toggleExplainBtn");
    if (explainBtn) {
      explainBtn.addEventListener("click", () => {
        state.showExplainDetails = !state.showExplainDetails;
        renderDemo();
      });
    }

    const saveBtn = document.getElementById("saveCorpusBtn");
    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        if (state.privacyNoSave) {
          showToast("已开启隐私模式，本次不写入语料库");
          return;
        }
        const saveKey = `${state.scenario}:${state.tone}:${state.tweak || "base"}`;
        state.savedKeys.add(saveKey);
        renderDemo();
        showToast("已加入本地语料库");
      });
    }

    const copyBtn = document.getElementById("copyResultBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        let textToCopy = "";
        if (state.mode === "polish") {
          textToCopy = getActivePolishText(sc);
        } else if (state.mode === "translate") {
          const temp = document.createElement("div");
          temp.innerHTML = sc.translateHtml;
          textToCopy = temp.textContent || "";
        } else {
          textToCopy = `${sc.summarizeTldr}\n- ${sc.summarizePoints.join("\n- ")}`;
        }
        try {
          await navigator.clipboard.writeText(textToCopy);
          showToast("已复制");
        } catch (_err) {
          showToast("已选中文本");
        }
      });
    }

    const replaceBtn = document.getElementById("replaceResultBtn");
    if (replaceBtn) {
      replaceBtn.addEventListener("click", () => {
        showToast(`已原地替换至 ${sc.sourceApp} · 原剪贴板已还原`);
      });
    }
  }

  function renderCorpusShowcase() {
    const listEl = document.getElementById("corpusShowcaseList");
    if (!listEl) return;

    document.querySelectorAll("[data-corpus-filter]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.corpusFilter === state.corpusFilter);
    });

    const filtered = CORPUS_SAMPLES.filter((item) => {
      if (state.corpusFilter === "all") return true;
      if (state.corpusFilter === "starred") return item.starred;
      return item.type === state.corpusFilter;
    });

    const visibleItems = state.corpusFilter === "all" ? filtered.slice(0, 3) : filtered;

    listEl.innerHTML = visibleItems
      .map(
        (item) => `
      <div class="corpus-item fade-in">
        <div class="corpus-item-meta">
          <span class="corpus-badges">
            <span class="type-pill type-${item.type}">${item.typeLabel}</span>
            <span>${item.tone}</span>
            <span>·</span>
            <span>${item.app}</span>
          </span>
          <span>${item.starred ? '<span class="corpus-star" aria-label="已星标">★</span> ' : ""}${item.time}</span>
        </div>
        <div class="corpus-diff">${item.html}</div>
        <p class="corpus-tip">${item.tip}</p>
      </div>
    `
      )
      .join("");
  }

  function bindGlobalEvents() {
    document.querySelectorAll("[data-peck-logo]").forEach((logoBtn) => {
      logoBtn.addEventListener("click", () => triggerPeck(logoBtn));
      logoBtn.addEventListener("mouseenter", () => triggerPeck(logoBtn));
    });

    document.querySelectorAll("[data-scenario]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.scenario = btn.dataset.scenario;
        state.tone = SCENARIOS[state.scenario].recommendedTone;
        state.tweak = null;
        state.showDiff = true;
        state.showExplainDetails = false;
        renderDemo();
      });
    });

    document.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mode = btn.dataset.mode;
        renderDemo();
      });
    });

    const privacyBtn = document.getElementById("demoPrivacyBtn");
    if (privacyBtn) {
      privacyBtn.addEventListener("click", () => {
        state.privacyNoSave = !state.privacyNoSave;
        renderDemo();
        showToast(state.privacyNoSave ? "隐私模式：本次不记录" : "已恢复语料记录");
      });
    }

    document.querySelectorAll("[data-download-trigger]").forEach((link) => {
      link.addEventListener("click", () => {
        showToast(`正在下载 ${link.dataset.assetName || "Hone"}`);
      });
    });

    document.querySelectorAll("[data-corpus-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.corpusFilter = btn.dataset.corpusFilter;
        renderCorpusShowcase();
      });
    });

    document.querySelectorAll("[data-copy-phrase]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const phrase = btn.dataset.copyPhrase || "";
        try {
          await navigator.clipboard.writeText(phrase);
          showToast(`已复制句式：${phrase}`);
        } catch (_err) {
          showToast(`句式已选中：${phrase}`);
        }
      });
    });

    const genReviewBtn = document.getElementById("demoGenerateReviewBtn");
    if (genReviewBtn) {
      genReviewBtn.addEventListener("click", () => {
        showToast("已基于 28 条本地语料刷新复盘报告与个人 Phrasebook");
      });
    }

    window.addEventListener("keydown", (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = (event.target && event.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (state.mode !== "polish") return;
      const toneIndex = Number(event.key) - 1;
      if (toneIndex >= 0 && toneIndex < TONES.length) {
        state.tone = TONES[toneIndex].key;
        state.tweak = null;
        renderDemo();
      }
    });
  }

  async function init() {
    bindGlobalEvents();
    renderDemo();
    renderCorpusShowcase();
    state.detectedPlatform = await detectPlatform();
    renderDownloadUI();
    fetchLatestRelease();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
