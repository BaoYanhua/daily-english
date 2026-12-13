/**
 * 内容库（只读静态数据）—— 从 v1 的 build/3-data.js 原样迁移。
 *
 * 包含：RAZ 阶梯、拼读阶段、高频词、动画/音频清单、免费站点、
 * 经典绘本、73 套平行书单、电子资源渠道、资料库识别规则、任务模板、家长锦囊。
 *
 * 这些是"内容"，不是"用户数据"：不进数据库、不随用户操作变化。
 * 要改内容直接改这里，改完重新构建前端即可。
 */

/* ============================================================================
 * DATA —— 静态内容库（不含界面逻辑，可独立在 Node 中加载测试）
 * ==========================================================================*/
export const DATA = {

  appVersion: "1.0",
  schemaVersion: 1,

  /* ------------------------------------------------------------------
   * RAZ 分级阶梯（aa → Z2，共 29 级）
   * g=美国年级参考  lx=蓝思值参考  w=每页词数  s=句式特点  t=家长要点
   * ------------------------------------------------------------------ */
  raz: [
    { c: "aa", g: "K", lx: "BR", w: "1–3 词", s: "单词或短语配大图，还没有完整句子", t: "以认读为主：看图能说出词就行，不要求拼写。用手指着词读，建立\"一个词一个位置\"的感觉。" },
    { c: "A", g: "K", lx: "BR", w: "2–5 词", s: "一页一句，同一句式反复（I see a…）", t: "重复句式最适合整句跟读。不要拆成一个个词念，让孩子把整句当\"一个声音单位\"记下来。" },
    { c: "B", g: "K", lx: "BR–70L", w: "3–7 词", s: "一页一句，句式开始有变化", t: "开始出现介词、复数。读完问一个 yes/no 问题（Is the cat big?），确认读懂了。" },
    { c: "C", g: "K", lx: "BR–70L", w: "4–9 词", s: "1–2 句一页，出现 and / because 等连接词", t: "鼓励孩子自己预测下一页。家长带读的比例要降下来，让她先读，你只补生词。" },
    { c: "D", g: "1", lx: "80–250L", w: "8–14 词", s: "2–3 句一页，开始出现对话", t: "让孩子区分\"谁在说话\"，试着读出不同语气。这是从\"念字\"到\"讲故事\"的转折点。" },
    { c: "E", g: "1", lx: "120–300L", w: "12–20 词", s: "3–4 句一页，有段落雏形", t: "先听懂大意，不要逐字翻译。读错的词别马上打断，读完一句再回头。" },
    { c: "F", g: "1", lx: "180–380L", w: "18–30 词", s: "4–6 句，多页连贯", t: "练连读，指读可以慢慢撤掉。速度上来之后，理解力会跟着上来。" },
    { c: "G", g: "1", lx: "230–450L", w: "30–45 词", s: "段落雏形，多段连贯", t: "试试先默读一遍再朗读，流利度会明显提升。生词先猜，读完再一起查。" },
    { c: "H", g: "1", lx: "280–500L", w: "40–60 词", s: "1–2 个短段落", t: "遇到生词不查、靠上下文猜——这是独立阅读的关键能力，宁可猜错也先别打断。" },
    { c: "I", g: "1", lx: "330–550L", w: "55–80 词", s: "2 段以上，有章节书雏形", t: "读完练复述：开头、中间、结尾各说一句。说不出来就翻回去看，不用背。" },
    { c: "J", g: "1–2", lx: "380–600L", w: "70–110 词", s: "多段落，句子更长", t: "桥梁书过渡期。可以开始上 Frog and Toad、Nate the Great 这类真正的\"书\"了。" },
    { c: "K", g: "2", lx: "450–650L", w: "100–150 词", s: "多段，情节有起伏", t: "进入二年级读物。开始要求\"读完能讲出发生了什么\"，而不只是读完。" },
    { c: "L", g: "2", lx: "450–650L", w: "120–180 词", s: "章节开端，句子更复杂", t: "一章一章读，读完一章停一下，回顾刚才的情节再继续。" },
    { c: "M", g: "2", lx: "500–700L", w: "150–220 词", s: "短章节，出现描写性语言", t: "注意形容词和比喻，这些是写作的输入。可以让孩子挑一句她最喜欢的。" },
    { c: "N", g: "2", lx: "550–750L", w: "200–300 词", s: "多章节，人物关系变复杂", t: "开始关注人物「为什么这么做」，从读故事转向读懂人物。" },
    { c: "O", g: "2", lx: "550–750L", w: "250–350 词", s: "章节书，叙事完整", t: "可以开始接触科普类（non-fiction），虚构和非虚构交替读。" },
    { c: "P", g: "2", lx: "600–800L", w: "300–400 词", s: "章节书，词汇量明显扩大", t: "生词开始成规模出现，准备一个\"生词本\"，但一次只记 3–5 个。" },
    { c: "Q", g: "3", lx: "620–800L", w: "400–600 词", s: "中章书", t: "三年级读物。开始能读整本章节书，注意保持每天固定阅读时间。" },
    { c: "R", g: "3", lx: "620–800L", w: "500–700 词", s: "中章书，情节多线", t: "读完可以写一两句读后感，中英混写都行，重点是\"有输出\"。" },
    { c: "S", g: "3", lx: "650–850L", w: "600–800 词", s: "中章书，主题更抽象", t: "开始读 Roald Dahl、Charlotte's Web 这类经典中章书。" },
    { c: "T", g: "3", lx: "650–850L", w: "700–1000 词", s: "长篇中章书", t: "阅读速度和耐力比\"读懂每个词\"更重要。" },
    { c: "U", g: "4", lx: "750–900L", w: "1000–1500 词", s: "长篇章节书", t: "四年级读物。可以开始读 Newbery 获奖作品里较简单的几本。" },
    { c: "V", g: "4", lx: "750–900L", w: "1200–1800 词", s: "长篇，多主题", t: "虚构与非虚构并重，科普阅读是拉开差距的地方。" },
    { c: "W", g: "4", lx: "800–950L", w: "1500–2000 词", s: "长篇，文学性增强", t: "开始关注作者怎么写的，而不只是写了什么。" },
    { c: "X", g: "4–5", lx: "850–1000L", w: "1800–2500 词", s: "青少年小说起步", t: "词汇量和背景知识开始成为瓶颈，需要靠广泛阅读补。" },
    { c: "Y", g: "5", lx: "850–1000L", w: "2000–3000 词", s: "青少年小说", t: "可以读 Harry Potter 第 1 册这类书了（约 900L）。" },
    { c: "Z", g: "5", lx: "900–1050L", w: "2500–3500 词", s: "青少年小说，主题深刻", t: "阅读理解的重点转向\"言外之意\"和\"作者观点\"。" },
    { c: "Z1", g: "5–6", lx: "950–1100L", w: "3000–4000 词", s: "青少年/成人读物过渡", t: "接近母语同龄人的阅读水平，开始读原版畅销书。" },
    { c: "Z2", g: "6+", lx: "1000–1120L", w: "3500+ 词", s: "成人读物", t: "完成分级体系，之后就是\"自由阅读\"了。" }
  ],

  /* ------------------------------------------------------------------
   * 自然拼读 7 阶段
   * ------------------------------------------------------------------ */
  phonics: [
    {
      id: "s1", name: "26 个字母音", en: "Letter Sounds", raz: "aa–B",
      goal: "看到字母能立刻发出它的\"音\"（不是字母名字）",
      tip: "关键区别：字母名字 B 读 /biː/，字母音读 /b/。拼读用的是字母音。不要按 a-b-c 顺序教，按\"高频先用\"的顺序教：s a t p i n 先学，因为这几个字母能立刻拼出 sat / pin / tap。",
      groups: [
        { name: "第一批：s a t p i n", words: ["sun", "sit", "sock", "apple", "ant", "alligator", "tiger", "top", "ten", "pig", "pen", "panda", "ink", "insect", "net", "nose", "nest"] },
        { name: "第二批：m d g o c k", words: ["map", "moon", "milk", "dog", "duck", "door", "goat", "gate", "girl", "octopus", "ox", "on", "cat", "car", "cup", "kite", "key", "king"] },
        { name: "第三批：e u r h b f l", words: ["egg", "elephant", "elbow", "umbrella", "up", "under", "rabbit", "red", "rain", "hat", "hand", "hen", "ball", "bat", "bear", "fish", "fan", "fox", "lion", "leg", "leaf"] },
        { name: "第四批：j v w x y z q", words: ["jam", "jet", "jump", "van", "vest", "violin", "water", "web", "window", "box", "fox", "six", "yellow", "yes", "yogurt", "zebra", "zoo", "zip", "queen", "quilt", "quick"] }
      ]
    },
    {
      id: "s2", name: "短元音 CVC 拼读", en: "CVC Words", raz: "aa–C",
      goal: "能把 c-a-t 三个音\"合\"成 cat，而不是 c-a-t 念三遍",
      tip: "这是自然拼读最核心的一步。方法是&quot;连续混音&quot;：先慢慢拉长 /k/…/æ/…/t/，再逐渐加快连成一个词。每天 5 分钟，一次 10 个词，比一次练 50 个有效得多。",
      groups: [
        { name: "短元音 a（嘴巴张大）", words: ["cat", "bat", "hat", "mat", "rat", "map", "cap", "tap", "bag", "jam", "fan", "man", "van", "sad"] },
        { name: "短元音 e（嘴巴扁）", words: ["bed", "red", "ten", "pen", "hen", "net", "wet", "jet", "leg", "pet", "men", "send"] },
        { name: "短元音 i（嘴巴放松）", words: ["pig", "big", "dig", "pin", "fin", "sit", "hit", "lip", "zip", "six", "win", "kid"] },
        { name: "短元音 o（嘴巴圆）", words: ["dog", "log", "box", "fox", "mop", "top", "hop", "pot", "hot", "dot", "nod", "job"] },
        { name: "短元音 u（嘴巴微张）", words: ["sun", "run", "fun", "bus", "cup", "pup", "nut", "hut", "bug", "mug", "cut", "gum"] }
      ]
    },
    {
      id: "s3", name: "辅音组合与双辅音", en: "Blends & Digraphs", raz: "B–D",
      goal: "看到 sh / ch / th 能当一个整体读，不再拆成两个音",
      tip: "双辅音（digraph）是\"两个字母发一个音\"：sh 不读 s+h。连缀（blend）是\"两个音快速连着读\"：st 还是能听到 s 和 t。搞清楚这两类，拼读会顺很多。",
      groups: [
        { name: "sh — 像\"嘘\"", words: ["ship", "shop", "fish", "dish", "shell", "shut", "wash"] },
        { name: "ch — 像\"吃\"", words: ["chin", "chip", "chop", "lunch", "much", "chair", "beach"] },
        { name: "th — 舌尖轻咬", words: ["this", "that", "thin", "bath", "moth", "three", "think"] },
        { name: "ck / ng", words: ["duck", "sock", "pick", "rock", "lock", "ring", "king", "sing", "long", "song"] },
        { name: "st / sp / sk", words: ["star", "stop", "step", "nest", "list", "spoon", "spin", "skip", "desk", "mask"] },
        { name: "bl / cl / fl / gl / pl", words: ["black", "blue", "clap", "clock", "flag", "flower", "glass", "glue", "plane", "play"] },
        { name: "br / cr / dr / fr / gr / tr", words: ["brown", "bread", "crab", "cry", "drum", "dress", "frog", "fruit", "green", "grass", "tree", "train"] }
      ]
    },
    {
      id: "s4", name: "Magic e 与长元音", en: "Magic E", raz: "B–E",
      goal: "看到词尾的 e，知道前面的元音要读\"字母名字\"",
      tip: "magic e 的规则：词尾 e 不发音，但会让前面的元音变成长音——cap 变 cape，kit 变 kite，hop 变 hope。用\"对比读\"效果最好：cap / cape、kit / kite、hop / hope 成对念。",
      groups: [
        { name: "a_e — a 读字母名字", words: ["cake", "make", "take", "lake", "gate", "name", "game", "late", "cane", "wave"] },
        { name: "i_e — i 读字母名字", words: ["bike", "like", "kite", "nine", "five", "ride", "time", "hide", "line", "smile"] },
        { name: "o_e — o 读字母名字", words: ["bone", "home", "nose", "rose", "note", "rope", "hole", "hope", "stone", "those"] },
        { name: "u_e — u 读字母名字", words: ["cube", "tube", "cute", "mute", "huge", "rule", "June"] },
        { name: "对比练习（短音 → 长音）", words: ["cap→cape", "kit→kite", "hop→hope", "cut→cute", "man→mane", "not→note"] }
      ]
    },
    {
      id: "s5", name: "元音组合与 r 控制", en: "Vowel Teams & R-Controlled", raz: "C–F",
      goal: "记住常见的\"两个元音一组发一个音\"，以及 ar / or / er 的读法",
      tip: "这一阶段靠\"记词族\"比记规则快。把 ai 的词放一起（rain, tail, wait, mail），孩子自己会看出规律。r 控制的三个最容易混：ar 卷舌、or 圆唇、er/ir/ur 三个几乎同音。",
      groups: [
        { name: "ai / ay — 读 /eɪ/", words: ["rain", "tail", "wait", "mail", "day", "play", "say", "way"] },
        { name: "ee / ea — 读 /iː/", words: ["tree", "see", "feet", "green", "tea", "sea", "read", "eat"] },
        { name: "oa / ow — 读 /oʊ/", words: ["boat", "coat", "road", "goat", "snow", "slow", "grow", "show"] },
        { name: "oo — 长短两种", words: ["book", "look", "good", "foot", "moon", "food", "zoo", "room"] },
        { name: "ou / ow — 读 /aʊ/", words: ["out", "house", "mouse", "cloud", "cow", "how", "now", "down"] },
        { name: "oi / oy — 读 /ɔɪ/", words: ["coin", "boil", "soil", "join", "boy", "toy", "joy", "enjoy"] },
        { name: "ar / or", words: ["car", "star", "farm", "park", "fork", "horse", "corn", "storm"] },
        { name: "er / ir / ur", words: ["her", "bird", "girl", "turn", "nurse", "shirt", "hurt"] }
      ]
    },
    {
      id: "s6", name: "多音节与词尾变化", en: "Syllables & Endings", raz: "D–G",
      goal: "能把长词切成音节读，认识 -s / -ing / -ed 三类词尾",
      tip: "长词不要一口气读，先切：rab-bit、pic-nic、sun-set。词尾变化是\"读懂语法\"的开始：-s 是复数或三单，-ing 是正在做，-ed 是已经做过。读的时候顺手说一句中文意思，语法感就建立起来了。",
      groups: [
        { name: "双音节词（切一拍）", words: ["rabbit", "sunset", "picnic", "button", "ladder", "pencil", "magnet", "basket", "kitten", "monster"] },
        { name: "词尾 -s / -es", words: ["cats", "dogs", "books", "boxes", "buses", "dishes", "wishes"] },
        { name: "词尾 -ing", words: ["running", "jumping", "playing", "reading", "swimming", "eating"] },
        { name: "词尾 -ed（三种读音）", words: ["played", "jumped", "looked", "wanted", "needed", "started"] },
        { name: "常见前缀", words: ["unhappy", "untie", "replay", "rewrite", "preview", "preheat"] }
      ]
    },
    {
      id: "s7", name: "流利度与高频词", en: "Fluency & Sight Words", raz: "C–J",
      goal: "读得顺、不卡顿，一眼认出高频词",
      tip: "流利不等于快，而是\"停顿在正确的地方\"。做法：同一段材料读 3 遍，第 3 遍录音，让孩子自己听第 1 遍和第 3 遍的差别。高频词（sight words）不用拼，要\"一眼认出\"，见词即读。",
      groups: [
        { name: "流利度练习法", words: ["同一本书读 3 遍", "第 3 遍录音", "回听对比", "标出停顿处", "角色对话分读"] },
        { name: "一眼认出（高频词）", words: ["the", "and", "you", "that", "was", "for", "are", "with", "they", "have", "from", "one", "what", "were", "when", "there"] }
      ]
    }
  ],

  /* ------------------------------------------------------------------
   * Dolch 高频词（一年级最重要的一批）
   * ------------------------------------------------------------------ */
  sight: {
    prePrimer: {
      name: "Pre-Primer（40 词）",
      note: "美国幼儿园阶段。目标：不看、不想，见词就读出来。",
      words: ["a", "and", "away", "big", "blue", "can", "come", "down", "find", "for", "funny", "go", "help", "here", "I", "in", "is", "it", "jump", "little", "look", "make", "me", "my", "not", "one", "play", "red", "run", "said", "see", "the", "three", "to", "two", "up", "we", "where", "yellow", "you"]
    },
    primer: {
      name: "Primer（52 词）",
      note: "美国一年级阶段。这一批过了，RAZ 到 D 级别会明显轻松。",
      words: ["all", "am", "are", "at", "ate", "be", "black", "brown", "but", "came", "did", "do", "eat", "four", "get", "good", "have", "he", "into", "like", "must", "new", "no", "now", "on", "our", "out", "please", "pretty", "ran", "ride", "saw", "say", "she", "so", "soon", "that", "there", "they", "this", "too", "under", "want", "was", "well", "went", "what", "white", "who", "will", "with", "yes"]
    }
  },

  /* ------------------------------------------------------------------
   * 媒介难度分级（动画 / 音频共用一套 5 级量表）
   * ------------------------------------------------------------------ */
  mediaLevels: [
    { id: 1, code: "L1", name: "启蒙", words: "1000 词以内", raz: "aa–C",
      desc: "建立「英语 = 好玩」的感觉。儿歌 + 极简动画，先看画面，再听声音。" },
    { id: 2, code: "L2", name: "起步", words: "约 1000 词", raz: "C–E",
      desc: "能听懂简单句和重复对话。开始「先看再听」，把看过的动画音频当背景音。" },
    { id: 3, code: "L3", name: "进阶", words: "约 1500 词", raz: "E–H",
      desc: "动画 + 裸听桥梁书并行。这一阶段开始脱离画面听故事，是很关键的跨越。" },
    { id: 4, code: "L4", name: "章节", words: "约 2500 词", raz: "H–K",
      desc: "章节书音频为主，动画转向科普类。目标是完成「大量裸听」。" },
    { id: 5, code: "L5", name: "自由", words: "3000 词以上", raz: "K+",
      desc: "原版电影、青少年小说音频。已经可以自己挑材料，家长只需把关。" }
  ],

  /* ------------------------------------------------------------------
   * 听力进阶路线（整理自「小泰亲子英语」路线图）
   * 阶段以听力词汇量为界；核心方法：先看再听、大量重复
   * ------------------------------------------------------------------ */
  route: {
    source: "整理自「小泰亲子英语」大量听力进阶路线图",
    principle: "先看再听、一季滚动重复、词汇量够了再往上走。",
    stages: [
      {
        id: 1, stage: "启蒙", words: "1000 词以前", raz: "aa–C",
        items: [
          { t: "动画片", v: ["《Wow English》前 4 季", "《Big Muzzy》前 6 集"] }
        ],
        method: ["先看再听", "每天 3–5 集", "一季滚动看 2–3 遍、听 5–10 遍（多重复）"]
      },
      {
        id: 2, stage: "起步", words: "约 1000 词", raz: "C–E",
        items: [
          { t: "动画片", v: ["《小猪佩奇》前 4 季"] }
        ],
        method: ["先看再听", "每天 3–5 集", "一季滚动看 2–3 遍、听 5–10 遍（多重复）"]
      },
      {
        id: 3, stage: "进阶", words: "约 1500 词", raz: "E–H",
        items: [
          { t: "动画片", v: ["《本和霍利的小王国》", "《布鲁伊》", "《西游记》", "《女巫麦格》"] },
          { t: "裸听（桥梁书）", v: ["《青蛙与蟾蜍》", "《女巫温妮》", "《小猪梅西》", "《大侦探内特》"] },
          { t: "动画巩固 + 科普", v: ["《螺丝钉》", "Do You Know"] }
        ],
        method: ["动画和裸听并行", "以魔法 / 温情主题的桥梁书为主", "积累科普词汇，助力非虚构阅读"]
      },
      {
        id: 4, stage: "章节", words: "约 2500 词", raz: "H–K",
        items: [
          { t: "章节书", v: ["《驯龙大师》", "《神奇树屋》", "《疯狂学校》"] }
        ],
        method: ["完成「大量裸听」", "不带画面听完整本书", "音频和纸质书交替"]
      }
    ]
  },

  /* ------------------------------------------------------------------
   * 动画 / 视频清单
   * lv: 1–5 对应 mediaLevels；src:"route" 表示来自上面那张路线图
   * links: {t:标签, q:搜索词} 或 {t:标签, u:完整网址}
   * ------------------------------------------------------------------ */
  videos: [
    /* ---------- L1 启蒙 ---------- */
    {
      name: "Wow English", en: "Wow! English", lv: 1, kind: "真人情景", len: "5–8 分钟/集", accent: "英音", src: "route",
      why: "路线图的第一部。Steve 老师用夸张的表情和动作教单词句型，语速慢、重复多，是典型的「可理解输入」。",
      how: "严格按图里的方法：每天 3–5 集，先看再听；一季滚动画 2–3 遍、听 5–10 遍。前 4 季就够用很久。",
      links: [{ t: "B 站", q: "Wow English 少儿英语" }, { t: "喜马拉雅", s: "Wow English" }]
    },
    {
      name: "Big Muzzy 玛泽的故事", en: "Big Muzzy", lv: 1, kind: "动画", len: "15 分钟/集", accent: "英音", src: "route",
      why: "路线图推荐。BBC 为「非英语国家儿童」专门做的教学片，剧情连贯、句子短、同一句式反复出现。",
      how: "只看前 6 集，反复看、反复听。它的设计本来就是靠重复把句子刻进去，不用贪多。",
      links: [{ t: "B 站", q: "Big Muzzy 玛泽的故事" }, { t: "喜马拉雅", s: "Big Muzzy" }]
    },
    {
      name: "Super Simple Songs", en: "Super Simple Songs", lv: 1, kind: "儿歌", len: "2–4 分钟/首", accent: "美音",
      why: "全球使用最广的启蒙儿歌，旋律好记、动作词多，适合建立「英语声音很熟悉」的感觉。",
      how: "一天 2–3 首，同一首反复一周。边唱边做动作，不要求唱准。",
      links: [{ t: "官网", u: "https://supersimple.com/" }, { t: "B 站", q: "Super Simple Songs" }, { t: "YouTube", u: "https://www.youtube.com/@SuperSimpleSongs" }]
    },
    {
      name: "Cocomelon", en: "Cocomelon", lv: 1, kind: "儿歌", len: "3–5 分钟/首", accent: "美音",
      why: "画面鲜艳、词汇生活化，是国内孩子最容易接受的英文儿歌之一。",
      how: "语速偏快，当背景音磨耳朵就行，不要要求跟唱。吃饭、洗漱时放着。",
      links: [{ t: "B 站", q: "Cocomelon 英文儿歌" }]
    },
    {
      name: "Maisy 小鼠波波", en: "Maisy Mouse", lv: 1, kind: "绘本动画", len: "5 分钟/集", accent: "英音",
      why: "句子极短、画面干净，和同名绘本一一对应，很容易建立「书—动画」的连接。",
      how: "只看已经读过的绘本对应的那几集。先读书、再看动画，孩子会很有成就感。",
      links: [{ t: "B 站", q: "小鼠波波 英文版" }]
    },
    {
      name: "Alphablocks", en: "Alphablocks", lv: 1, kind: "自然拼读动画", len: "3–5 分钟/集", accent: "英音",
      why: "BBC 专门为自然拼读做的动画。字母是会说话的角色，把「字母音 → 拼读过程」直接演出来。",
      how: "和「拼读闯关」配套看。一天 2 集，看完立刻回到 s1/s2 的字母音和 CVC 词卡上练 5 分钟。",
      links: [{ t: "B 站", q: "Alphablocks 自然拼读" }, { t: "YouTube", u: "https://www.youtube.com/@officialalphablocks" }]
    },

    /* ---------- L2 起步 ---------- */
    {
      name: "小猪佩奇（前 4 季）", en: "Peppa Pig", lv: 2, kind: "生活动画", len: "5 分钟/集", accent: "英音", src: "route",
      why: "路线图的第二部。句型日常、重复度高，是公认最好的「精听」材料之一。",
      how: "先看再听：一集看 3 遍（中文字幕 → 英文字幕 → 无字幕），一周精听 2–3 集；其余时间把这一季的音频当背景音听 5–10 遍。",
      links: [{ t: "B 站", q: "小猪佩奇 英文版 第一季" }, { t: "喜马拉雅", s: "小猪佩奇 英文" }, { t: "YouTube", u: "https://www.youtube.com/@OfficialPeppa" }]
    },
    {
      name: "Caillou 卡由", en: "Caillou", lv: 2, kind: "生活动画", len: "5 分钟/集", accent: "美音",
      why: "生活场景、语速比佩奇还慢一点，适合刚从儿歌过渡到故事的孩子。",
      how: "作为佩奇的「降级备选」：如果佩奇听不懂，先看卡由。",
      links: [{ t: "B 站", q: "卡由 英文版" }]
    },
    {
      name: "Dora 爱探险的朵拉", en: "Dora the Explorer", lv: 2, kind: "互动动画", len: "24 分钟/集", accent: "美音",
      why: "动画里会留停顿等孩子回答，天然适合练「开口」。",
      how: "跟着一起回答她提的问题（Say it with me!），这是少数可以「出声」看的动画。",
      links: [{ t: "B 站", q: "爱探险的朵拉 英文版" }]
    },
    {
      name: "Numberblocks", en: "Numberblocks", lv: 2, kind: "数学 + 英语", len: "5 分钟/集", accent: "英音",
      why: "数数、比较、加减的英文表达，都在故事里。",
      how: "想练数字词汇时用，不作为主力材料。",
      links: [{ t: "B 站", q: "Numberblocks 数字积木" }]
    },

    /* ---------- L3 进阶 ---------- */
    {
      name: "本和霍利的小王国", en: "Ben and Holly's Little Kingdom", lv: 3, kind: "动画", len: "11 分钟/集", accent: "英音", src: "route",
      why: "路线图推荐。和小猪佩奇同一个制作团队，但语速快一档、词汇更丰富，正好用来「往上够一点」。",
      how: "先看再听。如果吃力，说明佩奇还没吃透，回去多滚几遍佩奇的音频再回来。",
      links: [{ t: "B 站", q: "本和霍利的小王国 英文版" }]
    },
    {
      name: "布鲁伊", en: "Bluey", lv: 3, kind: "家庭动画", len: "7 分钟/集", accent: "澳音", src: "route",
      why: "路线图推荐。家庭对话自然、情绪和画面很清楚，但语速偏快。",
      how: "按图里的提醒：语速偏快、吃力可以跳过，不要硬啃。当泛听用，看完问一句 What did they play?",
      links: [{ t: "B 站", q: "布鲁伊 英文版" }]
    },
    {
      name: "西游记", en: "Journey to the West", lv: 3, kind: "分级动画", len: "5–8 分钟/集", accent: "美音", src: "route",
      why: "路线图推荐。情节孩子早就熟悉，理解负担小，适合把注意力放在「听懂英语怎么说」上。",
      how: "先看中文版建立剧情，再看英文版（Little Fox 版本有配套电子书和音频）。",
      links: [{ t: "B 站", q: "西游记 英文版 Little Fox" }, { t: "官网", u: "https://www.littlefox.com/" }]
    },
    {
      name: "女巫麦格", en: "Meg and Mog", lv: 3, kind: "绘本动画", len: "5 分钟/集", accent: "英音", src: "route",
      why: "路线图推荐。句子短、画面感强，魔法主题，和同名绘本高度对应。",
      how: "配合同名绘本看，读完一本看对应那集。",
      links: [{ t: "B 站", q: "女巫麦格 Meg and Mog 英文" }]
    },
    {
      name: "Little Fox 分级动画体系", en: "Little Fox", lv: 3, kind: "分级动画", len: "5–10 分钟/集", accent: "美音",
      why: "按 9 个难度级别编排，每级配套动画 + 电子书 + 小练习，和分级阅读的思路完全一致。",
      how: "按 Level 1 → 2 → 3 跟着走。看完一集再读同系列电子书，动画和阅读互相强化。",
      links: [{ t: "官网", u: "https://www.littlefox.com/" }, { t: "YouTube", u: "https://www.youtube.com/@LittleFoxKids" }]
    },
    {
      name: "螺丝钉", en: "The Fixies", lv: 3, kind: "科普动画", len: "5–6 分钟/集", accent: "英语配音", src: "route",
      why: "路线图推荐（动画巩固 + 科普）。每一集讲一个家电或工具的原理，科普词汇密集。",
      how: "每集一个小知识点，看完可以用中文问她「他们修好了什么」，再回到英文关键词。",
      links: [{ t: "B 站", q: "螺丝钉 英文版 Fixies" }]
    },
    {
      name: "Do You Know?", en: "Do You Know?", lv: 3, kind: "科普真人", len: "15 分钟/主题", accent: "英音", src: "route",
      why: "路线图推荐。BBC 用慢镜头和实物解释「这东西是怎么做出来的」，是最适合入门的非虚构材料。",
      how: "一次只看 1 个主题。看完积累 3–5 个科普词，就达到目标了。",
      links: [{ t: "B 站", q: "Do You Know BBC 科普" }]
    },

    /* ---------- L4 章节 ---------- */
    {
      name: "Octonauts 海底小纵队", en: "Octonauts", lv: 4, kind: "科普动画", len: "11 分钟/集", accent: "英音",
      why: "科普词汇量很大，是「从故事转向知识」的好跳板。",
      how: "先看中文版熟悉剧情，再看英文版，理解负担会小很多。",
      links: [{ t: "B 站", q: "海底小纵队 英文版" }]
    },
    {
      name: "Paw Patrol 汪汪队立大功", en: "Paw Patrol", lv: 4, kind: "动作动画", len: "11 分钟/集", accent: "美音",
      why: "孩子极爱看，但语速快、专有名词多，学习效率不算高。",
      how: "当「兴趣奖励」用（完成任务才能看），不要当学习材料。",
      links: [{ t: "B 站", q: "汪汪队 英文版" }]
    },
    {
      name: "Magic School Bus 神奇校车", en: "The Magic School Bus", lv: 4, kind: "科普动画", len: "25 分钟/集", accent: "美音",
      why: "科普经典，难度明显高一层。",
      how: "先读中文版绘本建立背景知识，再看英文版。",
      links: [{ t: "B 站", q: "神奇校车 英文版" }]
    },

    /* ---------- L5 自由 ---------- */
    {
      name: "原版动画电影", en: "Animated Movies", lv: 5, kind: "电影", len: "90 分钟", accent: "美音",
      why: "Finding Nemo / Frozen / Zootopia 这类，孩子有动力看完，且大多有配套绘本可延伸。",
      how: "分 3 次看完（每次 30 分钟）。第一遍中文字幕了解剧情，第二遍开英文字幕。",
      links: [{ t: "B 站", q: "英文原版 动画电影 少儿" }]
    },
    {
      name: "青少年小说改编电影", en: "Kids Novel Adaptations", lv: 5, kind: "真人电影", len: "90–120 分钟", accent: "英音 / 美音",
      why: "Matilda、The BFG、Charlie and the Chocolate Factory 这类，读完原著再看电影，理解度会高很多。",
      how: "先读完书（或听完音频）再看电影。看完对比「书里和电影哪里不一样」，是很好的口语话题。",
      links: [{ t: "B 站", q: "Matilda 玛蒂尔达 英文 电影" }]
    }
  ],

  /* ------------------------------------------------------------------
   * 音频清单（裸听 / 有声书 / 动画原声）
   * ------------------------------------------------------------------ */
  audios: [
    /* ---------- L1 启蒙 ---------- */
    {
      name: "Super Simple Songs 儿歌音频", en: "Super Simple Songs", lv: 1, kind: "儿歌音频", len: "2–4 分钟/首",
      why: "旋律本身就是记忆钩子。同一首反复听，词和调一起记进去。",
      how: "车上、洗漱、睡前放。一周只换一首，不要天天换。",
      links: [{ t: "B 站", q: "Super Simple Songs 合集" }, { t: "喜马拉雅", s: "Super Simple Songs" }]
    },
    {
      name: "Wow English 音频", en: "Wow! English", lv: 1, kind: "动画原声", len: "5–8 分钟/集", src: "route",
      why: "路线图的方法就是「先看再听」——看过画面之后听音频，孩子脑中会自动回放画面，这才是有效输入。",
      how: "看完 3–5 集，就把这几集的音频循环听 5–10 遍。听的时候不用坐着，玩玩具时放都行。",
      links: [{ t: "B 站", q: "Wow English 音频" }, { t: "喜马拉雅", s: "Wow English" }]
    },
    {
      name: "Big Muzzy 音频", en: "Big Muzzy", lv: 1, kind: "动画原声", len: "15 分钟/集", src: "route",
      why: "教学片本来就是靠重复设计的，音频版比动画更适合反复滚。",
      how: "前 6 集循环听，一天 1–2 集。听不懂的地方先跳过，别停下来解释。",
      links: [{ t: "B 站", q: "Big Muzzy 音频" }, { t: "喜马拉雅", s: "Big Muzzy" }]
    },
    {
      name: "Maisy 绘本音频", en: "Maisy Mouse", lv: 1, kind: "绘本音频", len: "3–5 分钟/本",
      why: "读完绘本再听音频，是最省力的「重复阅读」方式。",
      how: "读完一本纸质书，当晚就听这本书的音频。",
      links: [{ t: "B 站", q: "小鼠波波 英文 音频" }]
    },

    /* ---------- L2 起步 ---------- */
    {
      name: "小猪佩奇 音频（前 4 季）", en: "Peppa Pig Audio", lv: 2, kind: "动画原声", len: "5 分钟/集", src: "route",
      why: "路线图的核心做法：先看再听，一季听 5–10 遍。看只做一次，听才是主菜。",
      how: "把这一季看过的集数做成一个播放列表，每天当背景音放 30 分钟。半年听同一季都不算多。",
      links: [{ t: "B 站", q: "小猪佩奇 英文 音频" }, { t: "喜马拉雅", s: "小猪佩奇 英文" }]
    },
    {
      name: "Alphablocks 音频", en: "Alphablocks Audio", lv: 2, kind: "拼读音频", len: "3–5 分钟/集",
      why: "拼读需要「听准音」，音频比看动画更能专注在声音上。",
      how: "配合「拼读闯关」用：听一个音，跟一个音，再看词卡。",
      links: [{ t: "B 站", q: "Alphablocks 音频" }]
    },
    {
      name: "Caillou 音频", en: "Caillou Audio", lv: 2, kind: "动画原声", len: "5 分钟/集",
      why: "语速慢、句子短，是佩奇和更简单材料之间的安全垫。",
      how: "佩奇的音频听着太吃力时，换这个缓冲一两周。",
      links: [{ t: "B 站", q: "卡由 英文 音频" }]
    },

    /* ---------- L3 进阶 ---------- */
    {
      name: "本和霍利的小王国 音频", en: "Ben and Holly Audio", lv: 3, kind: "动画原声", len: "11 分钟/集", src: "route",
      why: "语速比佩奇快，是「往上够一级」的过渡材料。",
      how: "先看两三集，确认能跟上，再整季听音频。",
      links: [{ t: "B 站", q: "本和霍利的小王国 音频" }]
    },
    {
      name: "布鲁伊 音频", en: "Bluey Audio", lv: 3, kind: "动画原声", len: "7 分钟/集", src: "route",
      why: "家庭对话自然，情绪饱满，孩子容易听进去。",
      how: "当泛听，不要求全懂。听到熟悉的句子可以让她复述一句。",
      links: [{ t: "B 站", q: "布鲁伊 英文 音频" }]
    },
    {
      name: "西游记 音频", en: "Journey to the West Audio", lv: 3, kind: "动画原声", len: "5–8 分钟/集", src: "route",
      why: "情节熟悉，是「裸听」最好的第一步——不用猜剧情，只需听懂语言。",
      how: "看完一集动画，当天听这集的音频。",
      links: [{ t: "B 站", q: "西游记 英文 音频 Little Fox" }]
    },
    {
      name: "女巫麦格 音频", en: "Meg and Mog Audio", lv: 3, kind: "绘本音频", len: "5 分钟/集", src: "route",
      why: "魔法主题 + 短句，和绘本配套，适合睡前听。",
      how: "读完绘本听音频，一次 2–3 本。",
      links: [{ t: "B 站", q: "女巫麦格 音频" }]
    },
    {
      name: "科普音频（螺丝钉 / Do You Know）", en: "The Fixies / Do You Know", lv: 3, kind: "科普音频", len: "5–15 分钟/集", src: "route",
      why: "路线图里 1500 词阶段的重点：用科普内容积累非虚构词汇。",
      how: "先看再听。听完让她用中文讲一个知识点，再点出 3 个英文关键词。",
      links: [{ t: "B 站", q: "螺丝钉 英文 音频" }]
    },
    {
      name: "青蛙与蟾蜍（有声书）", en: "Frog and Toad", lv: 3, kind: "桥梁书音频", len: "一章 3–5 分钟", src: "route",
      why: "路线图点名的桥梁书。故事温情、句子短，是「从动画到裸听」最好的一本书。",
      how: "先亲子读一遍纸质书，再裸听。一章一章听，听完讲一句最喜欢的部分。",
      links: [{ t: "B 站", q: "Frog and Toad 英文 有声书" }, { t: "喜马拉雅", s: "Frog and Toad" }]
    },
    {
      name: "女巫温妮（有声书）", en: "Winnie the Witch", lv: 3, kind: "桥梁书音频", len: "5–8 分钟/本", src: "route",
      why: "路线图里「以魔法为主题」的桥梁书代表，图文配合好，孩子会主动想再听一遍。",
      how: "配合绘本听。同一个故事听 2–3 遍，第三遍可以让她跟着念。",
      links: [{ t: "B 站", q: "女巫温妮 英文 音频" }, { t: "喜马拉雅", s: "女巫温妮" }]
    },
    {
      name: "小猪梅西（有声书）", en: "Mercy Watson", lv: 3, kind: "桥梁书音频", len: "15–20 分钟/本", src: "route",
      why: "路线图点名的桥梁书。章节短、情节幽默，插图多，读起来没压力。",
      how: "一本分两次听。听之前先翻一遍图，知道大概发生了什么。",
      links: [{ t: "B 站", q: "Mercy Watson 小猪梅西 英文 有声书" }]
    },
    {
      name: "大侦探内特（有声书）", en: "Nate the Great", lv: 3, kind: "桥梁书音频", len: "15–20 分钟/本", src: "route",
      why: "路线图点名的桥梁书。侦探故事有悬念，孩子会想「听下去知道答案」。",
      how: "一次听完一本，听完让她猜「谁做的」，再回听关键几段。",
      links: [{ t: "B 站", q: "Nate the Great 英文 有声书" }]
    },

    /* ---------- L4 章节 ---------- */
    {
      name: "驯龙大师（有声书）", en: "Dragon Masters", lv: 4, kind: "章节书音频", len: "30–40 分钟/本", src: "route",
      why: "路线图 2500 词阶段的入门章节书。每本不长、结构固定，适合第一次啃整本。",
      how: "一天听半本，听完用中文复述这一章发生了什么。",
      links: [{ t: "B 站", q: "Dragon Masters 英文 有声书" }]
    },
    {
      name: "神奇树屋（有声书）", en: "Magic Tree House", lv: 4, kind: "章节书音频", len: "40–50 分钟/本", src: "route",
      why: "路线图推荐。冒险 + 历史 / 科普，美国小学经典，题材覆盖面广。",
      how: "先听中文版了解故事，再听英文版；同一本可以中文、英文交替。",
      links: [{ t: "B 站", q: "Magic Tree House 神奇树屋 有声书" }, { t: "喜马拉雅", s: "神奇树屋 英文" }]
    },
    {
      name: "疯狂学校（有声书）", en: "My Weird School", lv: 4, kind: "章节书音频", len: "45–60 分钟/本", src: "route",
      why: "路线图推荐。幽默校园故事，口语和日常表达特别多。",
      how: "语速偏快，第一遍可以对着中文版听，第二遍纯裸听。",
      links: [{ t: "B 站", q: "My Weird School 疯狂学校 英文 有声书" }]
    },

    /* ---------- L5 自由 ---------- */
    {
      name: "原版章节书 / 电影音频", en: "Chapter Books & Movies", lv: 5, kind: "章节书音频", len: "1 小时以上",
      why: "到了这一层，孩子已经能自己挑材料，家长只需要把关内容是否合适。",
      how: "先读完纸质书，再听音频。Harry Potter 这类可以从第 1 册开始。",
      links: [{ t: "B 站", q: "英文 章节书 有声书" }, { t: "喜马拉雅", s: "英文 章节书" }]
    },
    {
      name: "Harry Potter 有声书", en: "Harry Potter Audio", lv: 5, kind: "章节书音频", len: "每册 8–12 小时",
      why: "朗读版质量极高，是「从章节书到长篇」最经典的台阶（第 1 册约 900L）。",
      how: "先读完中文版或看一遍电影了解剧情，再听英文版。一天 20 分钟，一册听两三个月都正常。",
      links: [{ t: "B 站", q: "Harry Potter 英文 有声书" }, { t: "喜马拉雅", s: "哈利波特 英文" }]
    }
  ],

  /* ------------------------------------------------------------------
   * 免费/低成本资源网站
   * ------------------------------------------------------------------ */
  sites: [
    {
      name: "Unite for Literacy", url: "https://www.uniteforliteracy.com/",
      price: "完全免费 · 免注册", level: "aa–C", ico: "📖",
      note: "600+ 原创绘本，每页都有真人朗读按钮，还能切换成中文等 60 多种语言对照。起步阶段最省心的\"自己点着听\"的网站。"
    },
    {
      name: "Oxford Owl 免费电子书库", url: "https://www.oxfordowl.co.uk/for-home/find-a-book/library-page",
      price: "免费 · 需注册一次", level: "aa–J", ico: "🦉",
      note: "含 Oxford Reading Tree、Read Write Inc. 等英国小学主流体系，可按年龄 5–6 岁筛选。想走英式体系可以主用这个。"
    },
    {
      name: "Starfall", url: "https://www.starfall.com/",
      price: "部分免费", level: "字母 / 拼读", ico: "⭐",
      note: "老牌自然拼读网站，字母音、拼读的互动做得很扎实。每次只玩字母和拼读模块，10 分钟足够。"
    },
    {
      name: "Storyline Online", url: "https://storylineonline.net/",
      price: "完全免费", level: "C–H", ico: "🎬",
      note: "好莱坞演员给孩子朗读绘本，全部有字幕、制作精良。适合当\"睡前故事\"，不做练习，只培养兴趣。"
    },
    {
      name: "StoryWeaver", url: "https://storyweaver.org.in/",
      price: "完全免费", level: "aa–F", ico: "🌏",
      note: "开放版权绘本，可直接下载 PDF 和 A4 打印版，支持 380 多种语言。想打印小书做\"重复阅读\"时最好用。"
    },
    {
      name: "Free Kids Books", url: "https://freekidsbooks.org/",
      price: "完全免费", level: "aa–J", ico: "🐸",
      note: "按年级分类的免费 PDF，从分级读物到章节书都有。适合一次性下载一批放进平板离线看。"
    },
    {
      name: "Monkey Pen", url: "https://monkeypen.com/",
      price: "完全免费 · 免注册", level: "aa–D", ico: "🐵",
      note: "高分辨率免费 PDF 绘本，下载即用、可直接打印，画质比大多数免费站好。"
    },
    {
      name: "KizClub", url: "http://www.kizclub.com/",
      price: "完全免费", level: "S1–S3", ico: "✂️",
      note: "可打印的字母卡、拼读卡、迷你小书、手工。配合「拼读闯关」做实体卡片，孩子手上有东西会更有兴趣。"
    },
    {
      name: "RAZ / Reading A-Z", url: "https://www.raz-kids.com/",
      price: "付费 · 有少量免费样本", level: "aa–Z2", ico: "🔤",
      note: "你手上纸质 RAZ 的数字配套。有原音朗读和读后小测验。已有纸质书就以纸质为主，数字版用来\"听原音\"和做测验。"
    },
    {
      name: "Epic!", url: "https://www.getepic.com/",
      price: "付费 · 有免费试用", level: "aa–J", ico: "🚀",
      note: "4 万+ 电子书和有声书，按年龄和级别筛选。适合已经\"想读多少有多少\"、纸质书不够用的阶段。"
    },
    {
      name: "B 站（哔哩哔哩）", url: "https://search.bilibili.com/",
      price: "免费", level: "全部", ico: "📺",
      note: "国内最实际的动画/绘本朗读入口。直接搜\"Peppa Pig 英文版\"这类关键词就能找到合集。建议建一个\"稍后再看\"列表专门给孩子。"
    },
    {
      name: "喜马拉雅", url: "https://www.ximalaya.com/",
      price: "免费 + 付费", level: "全部", ico: "🎧",
      note: "英文绘本音频、分级读物配套音频很全。睡前、车上听，把\"听\"的时间利用起来。"
    },
    {
      name: "国际儿童数字图书馆", url: "https://en.childrenslibrary.org/",
      price: "免费", level: "B–J", ico: "🏛️",
      note: "老绘本扫描版，插图很美，多语言可选。适合当\"泛读浏览\"，没有分级但胜在量大、经典。"
    }
  ],

  /* ------------------------------------------------------------------
   * 经典绘本（勾选家里有的，一键加入书架）
   * lv: 1=aa–B 极简重复  2=B–D 简单情节  3=D–G 完整故事  4=G–J 桥梁书
   * ------------------------------------------------------------------ */
  classics: [
    { t: "Brown Bear, Brown Bear, What Do You See?", a: "Bill Martin Jr.", lv: 1 },
    { t: "Dear Zoo", a: "Rod Campbell", lv: 1 },
    { t: "Where's Spot?", a: "Eric Hill", lv: 1 },
    { t: "Goodnight Moon", a: "Margaret Wise Brown", lv: 1 },
    { t: "The Very Hungry Caterpillar", a: "Eric Carle", lv: 1 },
    { t: "No, David!", a: "David Shannon", lv: 1 },
    { t: "Hop on Pop", a: "Dr. Seuss", lv: 1 },
    { t: "Go, Dog. Go!", a: "P.D. Eastman", lv: 1 },
    { t: "Hug", a: "Jez Alborough", lv: 1 },
    { t: "Peek-a Who?", a: "Nina Laden", lv: 1 },
    { t: "Ten Little Fingers and Ten Little Toes", a: "Mem Fox", lv: 1 },
    { t: "Maisy's Bedtime", a: "Lucy Cousins", lv: 1 },
    { t: "We're Going on a Bear Hunt", a: "Michael Rosen", lv: 1 },
    { t: "Chicka Chicka Boom Boom", a: "Bill Martin Jr.", lv: 1 },
    { t: "Hand, Hand, Fingers, Thumb", a: "Al Perkins", lv: 1 },
    { t: "Are You My Mother?", a: "P.D. Eastman", lv: 1 },
    { t: "Mr. Brown Can Moo! Can You?", a: "Dr. Seuss", lv: 1 },
    { t: "The Snowy Day", a: "Ezra Jack Keats", lv: 1 },
    { t: "The Very Busy Spider", a: "Eric Carle", lv: 2 },
    { t: "The Mixed-Up Chameleon", a: "Eric Carle", lv: 2 },
    { t: "Pete the Cat: I Love My White Shoes", a: "Eric Litwin", lv: 2 },
    { t: "Pete the Cat and His Four Groovy Buttons", a: "Eric Litwin", lv: 2 },
    { t: "Green Eggs and Ham", a: "Dr. Seuss", lv: 2 },
    { t: "The Cat in the Hat", a: "Dr. Seuss", lv: 2 },
    { t: "Are You Ready to Play Outside?", a: "Mo Willems", lv: 2 },
    { t: "Don't Let the Pigeon Drive the Bus!", a: "Mo Willems", lv: 2 },
    { t: "Knuffle Bunny", a: "Mo Willems", lv: 2 },
    { t: "Where the Wild Things Are", a: "Maurice Sendak", lv: 2 },
    { t: "The Gruffalo", a: "Julia Donaldson", lv: 2 },
    { t: "Room on the Broom", a: "Julia Donaldson", lv: 2 },
    { t: "Owl Babies", a: "Martin Waddell", lv: 2 },
    { t: "If You Give a Mouse a Cookie", a: "Laura Numeroff", lv: 2 },
    { t: "Guess How Much I Love You", a: "Sam McBratney", lv: 2 },
    { t: "Big Red Barn", a: "Margaret Wise Brown", lv: 2 },
    { t: "The Tiny Seed", a: "Eric Carle", lv: 2 },
    { t: "10 Little Rubber Ducks", a: "Eric Carle", lv: 2 },
    { t: "Little Blue and Little Yellow", a: "Leo Lionni", lv: 2 },
    { t: "Swimmy", a: "Leo Lionni", lv: 2 },
    { t: "Rosie's Walk", a: "Pat Hutchins", lv: 2 },
    { t: "The Napping House", a: "Audrey Wood", lv: 2 },
    { t: "Curious George", a: "H.A. Rey", lv: 3 },
    { t: "Corduroy", a: "Don Freeman", lv: 3 },
    { t: "Madeline", a: "Ludwig Bemelmans", lv: 3 },
    { t: "Strega Nona", a: "Tomie dePaola", lv: 3 },
    { t: "Alexander and the Terrible, Horrible, No Good, Very Bad Day", a: "Judith Viorst", lv: 3 },
    { t: "Chrysanthemum", a: "Kevin Henkes", lv: 3 },
    { t: "Miss Nelson Is Missing!", a: "Harry Allard", lv: 3 },
    { t: "Blueberries for Sal", a: "Robert McCloskey", lv: 3 },
    { t: "Make Way for Ducklings", a: "Robert McCloskey", lv: 3 },
    { t: "The Giving Tree", a: "Shel Silverstein", lv: 3 },
    { t: "Llama Llama Red Pajama", a: "Anna Dewdney", lv: 3 },
    { t: "Froggy Gets Dressed", a: "Jonathan London", lv: 3 },
    { t: "The Rainbow Fish", a: "Marcus Pfister", lv: 3 },
    { t: "Doctor De Soto", a: "William Steig", lv: 3 },
    { t: "Sylvester and the Magic Pebble", a: "William Steig", lv: 3 },
    { t: "Amazing Grace", a: "Mary Hoffman", lv: 3 },
    { t: "Frog and Toad Are Friends", a: "Arnold Lobel", lv: 4 },
    { t: "Mouse Soup", a: "Arnold Lobel", lv: 4 },
    { t: "Little Bear", a: "Else Holmelund Minarik", lv: 4 },
    { t: "Henry and Mudge", a: "Cynthia Rylant", lv: 4 },
    { t: "Nate the Great", a: "Marjorie Weinman Sharmat", lv: 4 },
    { t: "Amelia Bedelia", a: "Peggy Parish", lv: 4 },
    { t: "Magic Tree House: Dinosaurs Before Dark", a: "Mary Pope Osborne", lv: 4 },
    { t: "Junie B. Jones and the Stupid Smelly Bus", a: "Barbara Park", lv: 4 },
    { t: "Horrid Henry", a: "Francesca Simon", lv: 4 },
    { t: "The Magic Finger", a: "Roald Dahl", lv: 4 }
  ],

  /* ------------------------------------------------------------------
   * RAZ 平行书单（横向拓展）
   * lv = 原图的 RAZ 档位；同一套书只收一次，跨级出现的在 note 里说明
   * type: 分级读物 / 绘本 / 桥梁书 / 章节书 / 科普 / 小说
   * ------------------------------------------------------------------ */
  parallel: [
    /* ---------- RAZ-aa ---------- */
    { id: "pearson-pre",    lv: "aa",    cn: "培生预备级",       en: "Pearson Reading Pre-level",        type: "分级读物", note: "含 At the Park 等，短句配图" },
    { id: "red-rocket",     lv: "aa",    cn: "红火箭",           en: "Red Rocket Readers",               type: "分级读物", note: "零基础友好，字母-音对应清楚" },
    { id: "heinemann",      lv: "aa",    cn: "海尼曼",           en: "Heinemann Leveled Readers",        type: "分级读物", note: "经典 GK 级，句式重复" },
    { id: "rainbow-rabbit", lv: "aa",    cn: "彩虹兔欢唱童谣",   en: "Rainbow Rabbit Sing Along",        type: "童谣绘本", note: "带音频，磨耳朵用" },
    { id: "rookie-toddler", lv: "aa",    cn: "Rookie Toddler",   en: "Rookie Toddler",                   type: "纸板绘本", note: "低幼真实照片书" },

    /* ---------- RAZ-A ---------- */
    { id: "scholastic-a",   lv: "A",     cn: "学乐小读者 A",     en: "Scholastic First Little Readers A", type: "分级读物", note: "25 册小薄本，A–D 成套买更划算" },
    { id: "ort-1",          lv: "A",     cn: "牛津树 L1",        en: "Oxford Reading Tree Stage 1",       type: "分级读物", note: "Biff Chip Kipper 主线起点" },
    { id: "bigcat-pre",     lv: "A",     cn: "大猫预备级 1&2",  en: "Collins Big Cat Pre-level",         type: "分级读物", note: "英国课堂常用，虚构非虚构都有" },
    { id: "potato-pals",    lv: "A",     cn: "牛津小土豆",       en: "Oxford Potato Pals",                type: "分级读物", note: "句式极简，适合整句跟读" },
    { id: "eric-carle",     lv: "A",     cn: "卡尔爷爷系列",     en: "Eric Carle",                        type: "绘本",     note: "Brown Bear、The Very Hungry Caterpillar 等" },

    /* ---------- RAZ-B ---------- */
    { id: "scholastic-b",   lv: "B",     cn: "学乐小读者 B",     en: "Scholastic First Little Readers B", type: "分级读物", note: "本单 RAZ-F 行另有一套同名的，封面不同" },
    { id: "maisy",          lv: "B",     cn: "小鼠波波系列",     en: "Maisy",                            type: "绘本",     note: "有配套动画，书和动画可以互相强化" },
    { id: "lulu",           lv: "B",     cn: "Lulu 成长系列",    en: "Lulu (Camilla Reid)",              type: "绘本",     note: "生活场景，翻翻书" },
    { id: "who-am-i",       lv: "B",     cn: "Who Am I?",        en: "Who Am I?",                        type: "科普绘本", note: "动物特写，猜谜式翻页" },

    /* ---------- RAZ-C ---------- */
    { id: "scholastic-c",   lv: "C",     cn: "学乐小读者 C",     en: "Scholastic First Little Readers C", type: "分级读物", note: "含 All About Dinosaurs" },
    { id: "biscuit",        lv: "C",     cn: "饼干狗",           en: "Biscuit (I Can Read)",             type: "分级读物", note: "RAZ-C 和 RAZ-D 两行都列了这套" },
    { id: "elephant-piggie",lv: "C",     cn: "小猪小象",         en: "Elephant and Piggie",              type: "绘本",     note: "全是对话，最适合分角色读" },
    { id: "little-critter", lv: "C",     cn: "小毛怪系列",       en: "Little Critter",                   type: "绘本",     note: "含 Just Me and My Dad" },
    { id: "ort-2",          lv: "C",     cn: "牛津树 L2",        en: "Oxford Reading Tree Stage 2",       type: "分级读物", note: "同一批人物，读起来有连续性" },

    /* ---------- RAZ-D ---------- */
    { id: "ort-3",          lv: "D",     cn: "牛津树 L3",        en: "Oxford Reading Tree Stage 3",       type: "分级读物" },
    { id: "scholastic-d",   lv: "D",     cn: "学乐小读者 D",     en: "Scholastic First Little Readers D", type: "分级读物" },
    { id: "pete-cat",       lv: "D",     cn: "皮特猫",           en: "Pete the Cat",                     type: "绘本",     note: "有歌曲版，节奏感强" },
    { id: "first-library",  lv: "D",     cn: "第一图书馆",       en: "Usborne My First Reading Library", type: "分级读物", note: "50 册，自然拼读 + 简单句并行" },

    /* ---------- RAZ-E ---------- */
    { id: "ort-4",          lv: "E",     cn: "牛津树 L4",        en: "Oxford Reading Tree Stage 4",       type: "分级读物" },
    { id: "scholastic-ef",  lv: "E",     cn: "学乐小读者 E/F",   en: "Scholastic First Little Readers E–F", type: "分级读物" },
    { id: "fly-guy",        lv: "E",     cn: "Fly Guy",          en: "Fly Guy",                          type: "桥梁书",   note: "RAZ-E 和 RAZ-F 两行都列了这套" },
    { id: "pete-cat-l1",    lv: "E",     cn: "皮特猫 L1",        en: "Pete the Cat (I Can Read L1)",     type: "分级读物", note: "含 Mars Mission 等" },
    { id: "natgeo-pre",     lv: "E",     cn: "国家地理分级 Pre", en: "National Geographic Kids Pre-reader", type: "科普分级", note: "真实照片，非虚构入门" },

    /* ---------- RAZ-F ---------- */
    { id: "ort-5",          lv: "F",     cn: "牛津树 L5",        en: "Oxford Reading Tree Stage 5",       type: "分级读物" },
    { id: "scholastic-b2",  lv: "F",     cn: "学乐小读者 B",     en: "Scholastic Little Readers B",      type: "分级读物", note: "原图 RAZ-F 行标注为「学乐小读者B」，封面与本单 B 级那套不同，按原图收录" },
    { id: "clifford",       lv: "F",     cn: "大红狗",           en: "Clifford the Big Red Dog",         type: "绘本",     note: "有 I Can Read 分级版和绘本版" },
    { id: "dog-man",        lv: "F",     cn: "神探狗狗",         en: "Dog Man",                          type: "漫画桥梁书", note: "孩子普遍很爱，读完会主动找下一本" },

    /* ---------- RAZ-G-H ---------- */
    { id: "ort-6",          lv: "G-H",   cn: "牛津树 L6",        en: "Oxford Reading Tree Stage 6",       type: "分级读物" },
    { id: "mercy-watson",   lv: "G-H",   cn: "小猪梅西",         en: "Mercy Watson",                     type: "桥梁书",   note: "章节短、插图多，桥梁书首选之一" },
    { id: "natgeo-1",       lv: "G-H",   cn: "国家地理分级 L1",  en: "National Geographic Kids Level 1", type: "科普分级" },
    { id: "henry-mudge",    lv: "G-H",   cn: "亨利与马吉",       en: "Henry and Mudge",                  type: "桥梁书",   note: "男孩和狗，句子短、情感真" },
    { id: "curious-george", lv: "G-H",   cn: "好奇猴乔治",       en: "Curious George",                   type: "绘本",     note: "经典系列，故事稍长" },

    /* ---------- RAZ-I ---------- */
    { id: "ort-7",          lv: "I",     cn: "牛津树 L7",        en: "Oxford Reading Tree Stage 7",       type: "分级读物" },
    { id: "winnie-witch",   lv: "I",     cn: "女巫温妮",         en: "Winnie the Witch",                 type: "绘本",     note: "魔法主题桥梁书，音频也好用" },
    { id: "frog-toad",      lv: "I",     cn: "青蛙与蟾蜍",       en: "Frog and Toad",                    type: "桥梁书",   note: "三个小故事一本，温情、耐读" },
    { id: "amelia-bedelia", lv: "I",     cn: "糊涂女佣",         en: "Amelia Bedelia",                   type: "桥梁书",   note: "靠双关语制造笑点，适合练语感" },
    { id: "nate-great",     lv: "I",     cn: "Nate the Great",   en: "Nate the Great",                   type: "桥梁书",   note: "侦探故事，孩子会想听下去" },

    /* ---------- RAZ-J-K ---------- */
    { id: "ort-8",          lv: "J-K",   cn: "牛津树 L8",        en: "Oxford Reading Tree Stage 8",       type: "分级读物" },
    { id: "magic-school-bus",lv:"J-K",   cn: "神奇校车",         en: "The Magic School Bus",             type: "科普绘本", note: "科普经典，难度上一档" },
    { id: "magic-tree-house",lv:"J-K",   cn: "神奇树屋",         en: "Magic Tree House",                 type: "章节书",   note: "冒险 + 历史 / 科普，美国小学经典" },
    { id: "press-start",    lv: "J-K",   cn: "方块兔",           en: "Press Start!",                     type: "桥梁书",   note: "游戏主题，图文混排" },
    { id: "natgeo-2",       lv: "J-K",   cn: "国家地理分级 L2",  en: "National Geographic Kids Level 2", type: "科普分级" },

    /* ---------- RAZ-L-N ---------- */
    { id: "merlin-missions",lv: "L-N",   cn: "梅林的任务",       en: "Magic Tree House: Merlin Missions", type: "章节书",  note: "神奇树屋的进阶分支，篇幅更长" },
    { id: "boxcar-children",lv: "L-N",   cn: "篷车少年",         en: "The Boxcar Children",              type: "章节书",   note: "经典侦探系列，语言简单" },
    { id: "dragon-masters", lv: "L-N",   cn: "驯龙大师",         en: "Dragon Masters",                   type: "章节书",   note: "每本短、结构固定，第一次啃整本很合适" },
    { id: "a-to-z-mysteries",lv:"L-N",   cn: "神奇事件 A-Z",     en: "A to Z Mysteries",                 type: "章节书",   note: "26 本字母系列，难度平稳" },
    { id: "my-weird-school",lv: "L-N",   cn: "疯狂学校",         en: "My Weird School",                  type: "章节书",   note: "幽默校园故事，口语表达多" },

    /* ---------- RAZ-O-R ---------- */
    { id: "natgeo-3",       lv: "O-R",   cn: "国家地理分级 L3",  en: "National Geographic Kids Level 3", type: "科普分级" },
    { id: "roald-dahl",     lv: "O-R",   cn: "罗尔德达尔",       en: "Roald Dahl",                       type: "章节书",   note: "Charlie and the Chocolate Factory 等" },
    { id: "charlottes-web", lv: "O-R",   cn: "夏洛的网",         en: "Charlotte's Web",                  type: "章节书",   note: "语言优美，适合精读一段" },
    { id: "i-survived",     lv: "O-R",   cn: "I Survived",       en: "I Survived",                       type: "章节书",   note: "真实历史事件改编，非虚构阅读的好入口" },
    { id: "geronimo-stilton",lv:"O-R",   cn: "老鼠记者",         en: "Geronimo Stilton",                 type: "章节书",   note: "排版活泼，读起来轻松" },

    /* ---------- RAZ-S-V ---------- */
    { id: "wimpy-kid",      lv: "S-V",   cn: "小屁孩日记",       en: "Diary of a Wimpy Kid",             type: "章节书",   note: "图文日记体，孩子读得飞快" },
    { id: "captain-underpants",lv:"S-V", cn: "内裤超人",         en: "Captain Underpants",               type: "章节书",   note: "幽默搞怪，兴趣驱动型" },
    { id: "secrets-of-droon",lv: "S-V",  cn: "多伦王国秘密",     en: "The Secrets of Droon",             type: "章节书",   note: "奇幻冒险系列，篇幅适中" },
    { id: "warriors",       lv: "S-V",   cn: "猫武士",           en: "Warriors",                         type: "章节书",   note: "长篇系列，爱读的孩子会一本接一本" },
    { id: "frindle",        lv: "S-V",   cn: "粉灵豆",           en: "Frindle",                          type: "章节书",   note: "校园题材，讲「造词」，很受小学生欢迎" },

    /* ---------- RAZ-W-Y ---------- */
    { id: "narnia",         lv: "W-Y",   cn: "纳尼亚传奇",       en: "The Chronicles of Narnia",         type: "章节书",   note: "奇幻经典，建议从《狮子、女巫和魔衣橱》开始" },
    { id: "christmas-carol",lv: "W-Y",   cn: "圣诞赞歌",         en: "A Christmas Carol",                type: "章节书",   note: "狄更斯，语言偏古典，可先读简化版" },
    { id: "who-was",        lv: "W-Y",   cn: "Who Was…?",        en: "Who Was…?",                        type: "传记科普", note: "名人传记系列，非虚构阅读主力" },

    /* ---------- RAZ-Z ---------- */
    { id: "harry-potter",   lv: "Z",     cn: "哈利波特",         en: "Harry Potter",                     type: "章节书",   note: "第 1 册约 900L，是长篇的经典台阶" },
    { id: "anne-frank",     lv: "Z",     cn: "安妮日记",         en: "The Diary of a Young Girl",        type: "传记",     note: "题材较重，建议大一点再读" },
    { id: "phantom-tollbooth",lv:"Z",    cn: "神奇收费亭",       en: "The Phantom Tollbooth",            type: "章节书",   note: "语言游戏多，中英对照读效果更好" },

    /* ---------- RAZ-Z1-Z2 ---------- */
    { id: "anne-green-gables",lv:"Z1-Z2",cn: "绿山墙的安妮",     en: "Anne of Green Gables",             type: "小说",     note: "文学性强，适合精读片段" },
    { id: "hobbit",         lv: "Z1-Z2", cn: "霍比特人",         en: "The Hobbit",                       type: "小说",     note: "奇幻入门长篇" },
    { id: "black-beauty",   lv: "Z1-Z2", cn: "黑骏马",           en: "Black Beauty",                     type: "小说",     note: "第一人称动物视角" },
    { id: "sherlock",       lv: "Z1-Z2", cn: "福尔摩斯",         en: "Sherlock Holmes",                  type: "小说",     note: "短篇探案集，单篇可独立读" },
    { id: "around-world",   lv: "Z1-Z2", cn: "八十天环游地球",   en: "Around the World in 80 Days",      type: "小说",     note: "冒险 + 地理，容易读进去" }
  ],

  /* ------------------------------------------------------------------
   * 电子资源渠道
   * access: online=确定有免费在线全文  borrow=可借阅  sub=订阅  video/audio=视频音频
   * covers: 限定只有这些书适用；省略表示全部适用
   * url 里 {q} 会被替换成书名
   * ------------------------------------------------------------------ */
  ebookChannels: [
    {
      id: "oxfordowl",
      name: "Oxford Owl 免费电子书库",
      short: "Oxford Owl",
      access: "online",
      price: "免费 · 注册一次",
      vpn: false,
      url: "https://www.oxfordowl.co.uk/for-home/find-a-book/library-page",
      note: "牛津官方免费库，网页直接翻页阅读。含 Oxford Reading Tree（Oxford Level 1–20，即 Biff / Chip / Kipper 主线）和 Winnie the Witch。注册后用「Levels」筛选对应 Stage 即可，不用搜书名。",
      covers: ["ort-1", "ort-2", "ort-3", "ort-4", "ort-5", "ort-6", "ort-7", "ort-8", "winnie-witch"]
    },
    {
      id: "gutenberg",
      name: "Project Gutenberg",
      short: "Gutenberg",
      access: "online",
      price: "完全免费 · 免注册",
      vpn: false,
      url: "https://www.gutenberg.org/ebooks/search/?query={q}",
      note: "公有领域经典的全文，可以直接在网页读，也可以下载 epub / mobi 放进 Kindle 或平板。没有版权限制的书这里最全。",
      covers: ["anne-green-gables", "black-beauty", "sherlock", "around-world", "christmas-carol"]
    },
    {
      id: "bili",
      name: "B 站 跟读 / 朗读视频",
      short: "B 站",
      access: "video",
      price: "免费",
      vpn: false,
      url: "https://search.bilibili.com/all?keyword={q}",
      note: "国内最实际的一条路。搜「书名 + 英文」通常能找到真人朗读或跟读视频，很多还带字幕。适合边看边跟读，但不算严格意义的电子书。",
      covers: null
    },
    {
      id: "xmly",
      name: "喜马拉雅 音频",
      short: "喜马拉雅",
      access: "audio",
      price: "免费 + 付费",
      vpn: false,
      url: "https://www.ximalaya.com/search/{q}",
      note: "主流童书几乎都有家长自制的朗读音频。配合「音频清单」当裸听材料用，价值比电子书还高。",
      covers: null
    },
    {
      id: "openlib",
      name: "Open Library",
      short: "Open Library",
      access: "borrow",
      price: "免费借阅 · 需注册",
      vpn: true,
      url: "https://openlibrary.org/search?q={q}",
      note: "需要能访问外网。注册后可借阅电子版，部分书支持在线阅读，借期到了会还回去。",
      covers: null
    },
    {
      id: "archive",
      name: "Internet Archive",
      short: "Internet Archive",
      access: "borrow",
      price: "免费借阅 · 需注册",
      vpn: true,
      url: "https://archive.org/search?query={q}",
      note: "需要能访问外网。童书存量很大，多数可借阅 1 小时或 14 天。注意它家搜索标题不一定精确，书名里的 the / a 可以去掉再搜。",
      covers: null
    },
    {
      id: "epic",
      name: "Epic!",
      short: "Epic!",
      access: "sub",
      price: "订阅制 · 有免费试用",
      vpn: true,
      url: "https://www.getepic.com/",
      note: "需要外网 + 订阅。4 万本童书和分级读物，Fly Guy、Pete the Cat、国家地理 Readers 这类都在里面，分级读物最全的一家。进站后搜书名。",
      covers: null
    }
  ],

  /* ------------------------------------------------------------------
   * 资料库识别规则：把文件名 / 路径映射成「分类 + 类型 + 级别」
   * categories 顺序有意义：从上往下第一个命中的生效（具体 → 泛化）
   * ------------------------------------------------------------------ */
  resourceRules: {
    kinds: [
      { id: "video", label: "视频", ico: "🎬", ext: ["mp4", "mkv", "avi", "mov", "wmv", "flv", "m4v", "rmvb", "ts", "webm", "mpg"] },
      { id: "audio", label: "音频", ico: "🎧", ext: ["mp3", "m4a", "wav", "aac", "flac", "ogg", "wma", "opus", "amr"] },
      { id: "ebook", label: "电子书", ico: "📖", ext: ["pdf", "epub", "mobi", "azw3", "djvu", "cbr", "cbz"] },
      { id: "point", label: "点读包", ico: "🖊️", ext: ["dab", "dp", "bnl", "apkg", "td"] },
      { id: "zip",   label: "压缩包", ico: "🗜️", ext: ["zip", "rar", "7z", "tar", "gz", "bz2"] },
      { id: "img",   label: "图片", ico: "🖼️", ext: ["jpg", "jpeg", "png", "gif", "webp", "bmp", "tif"] },
      { id: "doc",   label: "文档", ico: "📄", ext: ["doc", "docx", "ppt", "pptx", "xls", "xlsx", "txt", "csv"] },
      { id: "other", label: "其他", ico: "📦", ext: [] }
    ],
    categories: [
      { id: "raz",          label: "RAZ",        ico: "🔤", kw: ["raz", "reading a-z", "readinga-z"] },
      { id: "ort",          label: "牛津树",      ico: "🌳", kw: ["牛津树", "oxford reading tree", "biff", "chip", "kipper"] },
      { id: "heinemann",    label: "海尼曼",      ico: "📕", kw: ["海尼曼", "heinemann"] },
      { id: "redrocket",    label: "红火箭",      ico: "🚀", kw: ["红火箭", "red rocket"] },
      { id: "bigcat",       label: "大猫",        ico: "🐱", kw: ["大猫", "big cat"] },
      { id: "scholastic",   label: "学乐",        ico: "🎓", kw: ["学乐", "scholastic", "little readers"] },
      { id: "potato",       label: "牛津小土豆",  ico: "🥔", kw: ["小土豆", "potato pals"] },
      { id: "phonics",      label: "自然拼读",    ico: "🔡", kw: ["自然拼读", "phonics", "alphablocks", "字母积木", "高频词", "sight word", "sightword", "dolch", "jolly"] },
      { id: "songs",        label: "儿歌童谣",    ico: "🎵", kw: ["儿歌", "童谣", "super simple", "cocomelon", "巴塔木", "sing along"] },
      { id: "peppa",        label: "小猪佩奇",    ico: "🐷", kw: ["小猪佩奇", "peppa"] },
      { id: "maisy",        label: "小鼠波波",    ico: "🐭", kw: ["小鼠波波", "maisy"] },
      { id: "piggie",       label: "小猪小象",    ico: "🐘", kw: ["小猪小象", "elephant and piggie", "elephant & piggie"] },
      { id: "biscuit",      label: "饼干狗",      ico: "🐶", kw: ["饼干狗", "biscuit"] },
      { id: "flyguy",       label: "Fly Guy",     ico: "🪰", kw: ["fly guy", "苍蝇小子"] },
      { id: "petecat",      label: "皮特猫",      ico: "🎸", kw: ["皮特猫", "pete the cat"] },
      { id: "winnie",       label: "女巫温妮",    ico: "🧙", kw: ["女巫温妮", "winnie the witch"] },
      { id: "frogtoad",     label: "青蛙与蟾蜍",  ico: "🐸", kw: ["青蛙与蟾蜍", "frog and toad"] },
      { id: "natgeo",       label: "国家地理",    ico: "🌍", kw: ["国家地理", "national geographic"] },
      { id: "magicschool",  label: "神奇校车",    ico: "🚌", kw: ["神奇校车", "magic school bus"] },
      { id: "magictree",    label: "神奇树屋",    ico: "🏠", kw: ["神奇树屋", "magic tree house"] },
      { id: "dragonmasters",label: "驯龙大师",    ico: "🐉", kw: ["驯龙大师", "dragon masters"] },
      { id: "chapter",      label: "章节书",      ico: "📚", kw: ["章节书", "chapter book", "疯狂学校", "哈利波特", "猫武士", "小屁孩", "罗尔德"] },
      { id: "picture",      label: "绘本",        ico: "🖼️", kw: ["绘本", "picture book"] },
      { id: "other",        label: "其他",        ico: "📦", kw: [] }
    ]
  },

  /* ------------------------------------------------------------------
   * 每日任务模板
   * ------------------------------------------------------------------ */
  taskTemplates: [
    { id: "listen", ico: "🎧", name: "听读 1 本", hint: "听音频或家长读，孩子看图理解" },
    { id: "read", ico: "📖", name: "朗读 1 本", hint: "完整读一遍，读完记一次" },
    { id: "phonics", ico: "🔤", name: "拼读 5 分钟", hint: "字母音 / CVC 词卡，少量高频" },
    { id: "speak", ico: "🎙️", name: "跟读录音 1 段", hint: "录下来自己听，比家长纠正有效" },
    { id: "video", ico: "📺", name: "动画 / 音频 15 分钟", hint: "先看再听：一集看 2–3 遍，音频滚 5–10 遍" },
    { id: "sight", ico: "👀", name: "高频词 5 个", hint: "见词即读，不拼不背" }
  ],

  /* ------------------------------------------------------------------
   * 家长方法论
   * ------------------------------------------------------------------ */
  tips: [
    { t: "重复阅读比读新书更重要", d: "一本薄书读 3 遍，胜过 3 本各读 1 遍。第 1 遍听读理解、第 2 遍跟读模仿、第 3 遍自己读。重复才能把词从\"见过\"变成\"认识\"。" },
    { t: "每天 15 分钟，比周末 2 小时有效", d: "定一个固定时间（饭后或睡前）形成习惯。语言学习靠频率，不靠单次时长。" },
    { t: "不要逐字翻译", d: "先用图和上下文猜意思，读完整本再讨论。翻译太多会养成\"中文依赖\"，读得慢而且走不远。" },
    { t: "自然拼读要\"少量高频\"", d: "每天 5 分钟字母音/CVC，比一次 30 分钟强。拼读是肌肉记忆，靠的是重复次数。" },
    { t: "口语先\"跟读\"再\"自由说\"", d: "一年级不要求自由表达。把句子读顺、模仿语调，就是在练口语。别逼孩子\"用英语说话\"。" },
    { t: "录音是最好用的口语工具", d: "让孩子自己听\"刚才读的\"，比家长纠正十遍有效。她自己能听出差别，这就是自我纠正。" },
    { t: "级别不要跳太快", d: "一本读不顺就退回半级，读得顺再进。宁可简单但流利，不要难但卡顿——卡顿会摧毁兴趣。" },
    { t: "动画要\"精听 1 集\"而不是\"看 5 集\"", d: "同一集看 3 遍：中文字幕 → 英文字幕 → 无字幕。看 5 集新片子的吸收量，远不如 1 集看 3 遍。" },
    { t: "奖励要小而密", d: "每天 1 颗星，攒够换一个小奖励。别用\"读完这一整套就买玩具\"——太远的目标对一年级没有驱动力。" },
    { t: "家长不用会英语", d: "网站里的发音按钮和音频就是给你用的。你负责\"陪着\"和\"打卡\"，发音交给工具。" }
  ]
};
