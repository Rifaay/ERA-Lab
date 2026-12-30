// Builds the tester guide. Usage: node docs/build-guide.mjs
// Raw screenshots live in public/guide/raw/. The numbered pins are drawn INTO copies of them (public/guide/), so no browser,
// zoom or screen size can move a pin off its control. Also writes dist-guide/ERA-Lab-guide-{en,ar}.pdf.
// Needs Chrome or the Playwright headless shell; set CHROME to its path if it is not found.
// Writes public/guide.html (screenshots linked from public/guide/) and dist-guide/ERA-Lab-guide.html (screenshots inlined, for the artifact).
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CHROME = process.env.CHROME || [
  join(process.env.USERPROFILE || "", "AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe"),
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);
if (!CHROME) throw new Error("No Chrome found: set CHROME to its path");
const chrome = (...args) => spawnSync(CHROME, ["--no-sandbox", "--disable-gpu", "--hide-scrollbars", ...args], { stdio: "ignore" });

const W = 375, H = 812;
// Each step: image base name, callouts [x, y] in screenshot px (English layout; mirrored for Arabic), and text per language.
const coach = [
  { img: "today", pinsAr: [[88,66,268,38],[26,176,332,86],[26,490,84,46],[123,745,46,46]], pins: [[14,66,272,38],[16,161,344,90],[255,455,95,36],[205,748,48,48]],
    en: { h: "Today: who needs you", p: "Your home screen. It lists the archers who need attention first.", l: ["Headline: how many archers need you.", "This week's numbers: arrows, sessions shot, readiness.", "Start Session: jump straight to the range for that archer.", "The yellow target is Range, always one tap away."] },
    ar: { h: "اليوم: من يحتاجك", p: "شاشتك الرئيسية. تعرض الرماة الذين يحتاجون اهتمامك أولاً.", l: ["العنوان: عدد الرماة الذين يحتاجونك.", "أرقام الأسبوع: الأسهم والجلسات والجاهزية.", "ابدأ جلسة: انتقل مباشرة للرمي مع هذا الرامي.", "الهدف الأصفر هو الرمي، دائماً على بُعد لمسة."] } },
  { img: "archers", pinsAr: [[65,77,291,42],[18,77,43,42],[16,136,334,60],[232,388,121,40]], pins: [[16,77,291,42],[316,77,43,42],[16,140,328,52],[16,358,163,44]],
    en: { h: "Archers: your roster", p: "Everyone you coach, in one list.", l: ["Search by name.", "The bell filters to archers who need you.", "Tap an archer to open their page.", "Add an archer."] },
    ar: { h: "الرماة: قائمتك", p: "كل من تدرّبهم في قائمة واحدة.", l: ["ابحث بالاسم.", "الجرس يعرض من يحتاجك فقط.", "المس رامياً لفتح صفحته.", "أضف رامياً."] } },
  { img: "add", pinsAr: [[164,222,188,44],[188,308,164,44],[188,392,164,44],[239,512,113,44]], pins: [[16,206,191,43],[16,289,165,43],[16,373,165,43],[16,493,130,44]],
    en: { h: "Add an archer", p: "Name, birth date, discipline and stage are enough to start. Use a test name while you try the app.", l: ["Full name.", "Date of birth sets the age band (youth, junior, adult, master).", "Discipline: recurve or barebow, and the stage (1 Beginner to 4 Elite).", "Save Profile turns on once the name is filled."] },
    ar: { h: "إضافة رامٍ", p: "الاسم وتاريخ الميلاد والفئة والمرحلة تكفي للبدء. استخدم اسماً تجريبياً أثناء التجربة.", l: ["الاسم الكامل.", "تاريخ الميلاد يحدد الفئة العمرية.", "النوع: ريكرف أو باربو، والمرحلة (١ مبتدئ إلى ٤ نخبة).", "زر الحفظ يعمل بعد كتابة الاسم."] } },
  { img: "archer", pinsAr: [[16,108,343,50],[23,185,43,43],[22,342,336,182],[4,575,366,160]], pins: [[16,108,343,50],[306,186,43,43],[16,310,334,218],[8,545,350,150]],
    en: { h: "An archer's page", p: "Everything about one archer in one place.", l: ["Four tabs: Overview, Sessions, Assess, Goals.", "Name, stage and discipline. The pencil edits the profile.", "Tiles open Sessions, Assess, Goals and this archer's Report (a PDF you can share).", "Plan, Readiness and Review summaries. Tap any to open."] },
    ar: { h: "صفحة الرامي", p: "كل شيء عن رامٍ واحد في مكان واحد.", l: ["أربعة تبويبات: نظرة عامة، الجلسات، التقييم، الأهداف.", "الاسم والمرحلة والنوع. القلم لتعديل الملف.", "البطاقات تفتح الجلسات والتقييم والأهداف وتقرير الرامي (ملف PDF للمشاركة).", "ملخصات الخطة والجاهزية والفيديو. المس أي منها لفتحه."] } },
  { img: "range", pinsAr: [[26,178,334,42],[26,262,334,84],[26,372,334,262],[26,682,334,46]], pins: [[16,172,334,34],[16,252,334,76],[16,358,334,300],[16,686,334,48]],
    en: { h: "Range: score arrow by arrow", p: "Three steps: Setup, Range, Review. On the target, press, slide and lift to place each arrow.", l: ["The three steps: 1 Setup, 2 Range, 3 Review.", "Choose who is shooting.", "Distance, target face and arrows per end.", "Start Session. A finished session is saved in the archer's Sessions."] },
    ar: { h: "الرمي: سجّل كل سهم", p: "ثلاث خطوات: الإعداد ثم الرمي ثم المراجعة. على الهدف: المس وحرّك وارفع إصبعك لتسجيل كل سهم.", l: ["الخطوات الثلاث: ١ الإعداد، ٢ الرمي، ٣ المراجعة.", "اختر من يرمي.", "المسافة ووجه الهدف وعدد الأسهم في الجولة.", "ابدأ الجلسة. تُحفظ الجلسة المنتهية في جلسات الرامي."] } },
  { img: "archer-assess", pinsAr: [[16,108,343,50],[16,344,343,78],[16,552,343,58],[14,628,214,44]], pins: [[16,108,343,50],[16,328,343,100],[16,523,321,56],[146,597,213,44]],
    en: { h: "Assess: one skill at a time", p: "Rate each skill from 1 to 5. The dots show your progress through the list.", l: ["Switch between archer tabs.", "Technical, Physical, Mental or Competition.", "Tap the score, 1 (needs work) to 5 (strong).", "Next moves to the following skill."] },
    ar: { h: "التقييم: مهارة تلو الأخرى", p: "قيّم كل مهارة من ١ إلى ٥. النقاط تُظهر تقدمك في القائمة.", l: ["تنقّل بين تبويبات الرامي.", "فني أو بدني أو ذهني أو منافسة.", "المس الدرجة، ١ (يحتاج عملاً) إلى ٥ (قوي).", "التالي ينقلك للمهارة التالية."] } },
  { img: "report", pinsAr: [[26,181,333,52],[26,257,334,44],[26,318,334,36],[26,369,334,44],[38,521,294,200]], pins: [[16,168,328,52],[16,244,334,44],[16,305,334,36],[16,356,334,44],[28,508,294,200]],
    en: { h: "Report: a PDF for the archer", p: "Pick a period and the sections, then save the report as a PDF to share. Open it from the Report tile on the archer's page.", l: ["Choose Week, Month, Year, Dates or All.", "Step back and forward through periods.", "Include: tick the sections you want in the report.", "Save as PDF: the print window opens, choose Save as PDF.", "The report itself, shown below as it will print."] },
    ar: { h: "التقرير: ملف PDF للرامي", p: "اختر المدة والأقسام، ثم احفظ التقرير بصيغة PDF لمشاركته. افتحه من بطاقة التقرير في صفحة الرامي.", l: ["اختر أسبوع أو شهر أو سنة أو تواريخ أو الكل.", "تنقّل بين المدد السابقة والتالية.", "يتضمن: حدد الأقسام التي تريدها في التقرير.", "احفظ PDF: تفتح نافذة الطباعة، اختر «حفظ بصيغة PDF».", "التقرير نفسه، يظهر أسفلها كما سيُطبع."] } },
  { img: "report-doc", pinsAr: [[44,108,278,165],[44,336,278,26],[44,366,278,52],[44,682,278,60]], pins: [[44,100,278,150],[44,296,278,26],[44,326,278,50],[44,650,278,60]],
    en: { h: "Report: what stands out", p: "Numbers first, then plain-language findings, each compared with the period before.", l: ["Stat tiles: sessions, group size, X + 10 rate and best session, each with its change.", "What stands out: the six things most worth telling the archer.", "The biggest leak of points comes first (here, fliers).", "Where the points went: every lost point is given one cause."] },
    ar: { h: "التقرير: أبرز الملاحظات", p: "الأرقام أولاً، ثم ملاحظات بلغة بسيطة، وكل منها مقارَن بالمدة السابقة.", l: ["بطاقات الأرقام: الجلسات وحجم المجموعة ونسبة X و١٠ وأفضل جلسة، مع التغيّر في كل منها.", "أبرز الملاحظات: أهم ست نقاط تستحق أن تُقال للرامي.", "أكبر مصدر لفقد النقاط يأتي أولاً (هنا السهام الشاردة).", "أين ذهبت النقاط: كل نقطة مفقودة تُنسب إلى سبب واحد."] } },
  { img: "report-map", pinsAr: [[44,290,278,28],[72,345,236,240],[44,598,278,45],[44,660,300,60]], pins: [[44,300,278,28],[72,355,230,230],[44,598,278,45],[44,668,300,60]],
    en: { h: "Report: shot map", p: "Every plotted arrow on the target, with the group ringed in yellow.", l: ["The shot map and grouping.", "Each dot is an arrow plotted in Range.", "The yellow ring is the group; the cross is its centre.", "Results by distance: arrows, average, group size and centre."] },
    ar: { h: "التقرير: خريطة السهام", p: "كل سهم سُجّل على الهدف، والمجموعة محاطة بدائرة صفراء.", l: ["خريطة السهام والتجميع.", "كل نقطة سهم سُجّل في الرمي.", "الدائرة الصفراء هي المجموعة، والعلامة مركزها.", "النتائج حسب المسافة: الأسهم والمتوسط وحجم المجموعة والمركز."] } },
  { img: "plan", pinsAr: [[16,64,343,45],[14,136,120,38],[16,200,334,50]], pins: [[16,64,343,45],[250,137,109,36],[16,200,334,50]],
    en: { h: "Plan", p: "Season plans and the exercise library. Plans can be sent to an archer's own app once they have joined.", l: ["Switch between Plans and Exercises.", "Create a new plan.", "Your plans appear here."] },
    ar: { h: "الخطة", p: "خطط الموسم ومكتبة التمارين. يمكن إرسال الخطط لتطبيق الرامي بعد انضمامه.", l: ["بدّل بين الخطط والتمارين.", "أنشئ خطة جديدة.", "تظهر خططك هنا."] } },
  { img: "video", pinsAr: [[234,128,118,50],[64,130,155,44],[16,276,334,152],[16,550,334,80]], pins: [[16,124,161,43],[190,124,150,43],[16,276,334,152],[16,548,334,80]],
    en: { h: "Video: record and review shots", p: "Record a shot or import clips, then tag shot phases and faults. Review works best in Chrome or Edge on a PC; on a phone clips open one at a time.", l: ["Record a shot with the phone camera.", "Import clips you already have.", "Warning: clips live only on this phone. Save them to the gallery.", "Your clips, newest first. Tap one to analyse."] },
    ar: { h: "الفيديو: صوّر وراجع الرميات", p: "صوّر رمية أو استورد مقاطع، ثم ضع علامات على مراحل الرمية والأخطاء. المراجعة تعمل أفضل على Chrome أو Edge في الكمبيوتر؛ على الهاتف تُفتح المقاطع واحداً تلو الآخر.", l: ["صوّر رمية بكاميرا الهاتف.", "استورد مقاطع موجودة.", "تنبيه: المقاطع محفوظة على هذا الهاتف فقط. احفظها في المعرض.", "مقاطعك، الأحدث أولاً. المس مقطعاً لتحليله."] } },
  {"img":"lab-tag","pinsAr":[[39,192,306,44],[45,236,300,142],[269,482,90,44]],"pins":[[30,145,306,44],[30,200,300,190],[16,481,124,44]],"en":{"h":"Video: tag a clip, then Analyse","p":"Tap a clip to open it. Link it to the arrow it shows, mark it Good shot or Fault, and tap the faults you saw. Analyse opens the full review (the Labeller), which works best on a computer. The test clip here has no archer in it.","l":["Good shot or Fault, in one tap.","The faults you saw. More faults shows the full list.","Analyse opens the Labeller."]},"ar":{"h":"الفيديو: صنّف المقطع ثم حلّله","p":"المس المقطع لفتحه. اربطه بالسهم الذي يظهره، وحدّد رمية جيدة أو خطأ، ثم المس الأخطاء التي رأيتها. زر حلّل يفتح المراجعة الكاملة (المُعلِّم)، وتعمل أفضل على الكمبيوتر. المقطع التجريبي هنا لا يظهر فيه رامٍ.","l":["رمية جيدة أو خطأ بلمسة واحدة.","الأخطاء التي رأيتها. المزيد يعرض القائمة كاملة.","حلّل يفتح المُعلِّم."]}},
  {"img":"lab-play","w":1280,"h":800,"pins":[[289,56,322,573],[12,628,876,40],[12,683,684,44],[716,683,172,44],[0,738,900,62]],"en":{"h":"Labeller: watch the shot","p":"The clip opens full screen. Play it slowly and step through it frame by frame.","l":["The clip being reviewed.","The timeline: tap it to jump to any moment.","Back one frame, Play, forward one frame.","Playback speed, from ⅛× to 1×.","The five tabs: Play, Phases, Points, Draw, More."]},"ar":{"h":"المُعلِّم: شاهد الرمية","p":"يفتح المقطع بملء الشاشة. شغّله ببطء وتقدّم فيه إطاراً إطاراً.","l":["المقطع قيد المراجعة.","الخط الزمني: المسه للانتقال إلى أي لحظة.","إطار للخلف، تشغيل، إطار للأمام.","سرعة التشغيل من ⅛× إلى ١×.","التبويبات الخمسة: تشغيل، المراحل، النقاط، رسم، المزيد."]}},
  {"img":"lab-phases","w":1280,"h":800,"pins":[[12,683,686,44],[706,683,182,44],[12,628,876,40],[917,114,337,352]],"en":{"h":"Labeller: mark the eight phases","p":"Move to the moment a phase begins and press the yellow button. It then moves on to the next phase.","l":["Mark the phase here: Stance, Hook and grip, Raise, Draw, Anchor, Transfer and hold, Release, Follow-through.","Find phases marks what it can measure from the archer's body. If it sees no shot it marks nothing and says so. Undo removes the last one.","Every mark appears on the timeline, numbered.","The list shows the time of each phase."]},"ar":{"h":"المُعلِّم: علّم المراحل الثماني","p":"انتقل إلى لحظة بدء المرحلة واضغط الزر الأصفر، فينتقل إلى المرحلة التالية.","l":["علّم المرحلة هنا: الوقفة، وضع الأصابع والقبضة، رفع القوس، السحب، الارتكاز، النقل والتثبيت، الإطلاق، المتابعة.","اعثر على المراحل يعلّم ما يمكن قياسه من جسم الرامي. وإن لم يجد رمية فلا يعلّم شيئاً ويخبرك. تراجع يلغي آخر علامة.","كل علامة تظهر على الخط الزمني مرقّمة.","تعرض القائمة وقت كل مرحلة."]}},
  {"img":"lab-points","w":1280,"h":800,"pins":[[12,631,876,44],[12,683,257,44],[311,56,278,494]],"en":{"h":"Labeller: body points","p":"Place points on the head, shoulders, elbows and hands to see how the body moves through the shot.","l":["Choose which point you are placing next.","Follow points carries them through the clip. Track body (AI) finds the body on this device.","Tap the picture to place the point. Hold a point to move it; flick it down to remove it."]},"ar":{"h":"المُعلِّم: نقاط الجسم","p":"ضع نقاطاً على الرأس والكتفين والمرفقين واليدين لترى كيف يتحرك الجسم خلال الرمية.","l":["اختر النقطة التي ستضعها تالياً.","تتبّع النقاط ينقلها عبر المقطع. تتبّع الجسم (ذكاء اصطناعي) يجد الجسم على هذا الجهاز.","المس الصورة لوضع النقطة. اضغط مطولاً لتحريكها، واسحبها للأسفل بسرعة لحذفها."]}},
  {"img":"lab-draw","w":1280,"h":800,"pins":[[12,657,236,44],[252,657,140,44],[396,657,64,44],[310,190,120,200]],"en":{"h":"Labeller: draw on the frame","p":"Draw on the frame to show the archer what you see.","l":["Tools: line, arrow, circle, angle, pen.","Four colours.","Undo removes the last drawing.","Press and drag on the picture to draw. Hold a drawing to move it; flick it down to remove it."]},"ar":{"h":"المُعلِّم: ارسم على الإطار","p":"ارسم على الإطار لتُري الرامي ما تراه.","l":["الأدوات: خط، سهم، دائرة، زاوية، قلم.","أربعة ألوان.","تراجع يمسح آخر رسم.","اضغط واسحب على الصورة للرسم. اضغط مطولاً على الرسم لتحريكه، واسحبه للأسفل بسرعة لحذفه."]}},
  {"img":"lab-more","w":1280,"h":800,"pins":[[12,529,92,42],[112,529,164,42],[12,607,876,44],[12,685,876,44]],"en":{"h":"Labeller: snapshot, labels and tracker","p":"Keep what you marked.","l":["Snapshot saves the current frame with your drawings, so it can go in the archer's report.","Download labels file saves your marks as a file.","Body tracker: Standard or More accurate.","Clip starts at: the full shot, or from Draw, Anchor or Hold."]},"ar":{"h":"المُعلِّم: اللقطة والعلامات والتتبّع","p":"احتفظ بما علّمته.","l":["لقطة تحفظ الإطار الحالي مع رسومك ليدخل في تقرير الرامي.","نزّل ملف العلامات يحفظ علاماتك كملف.","متتبّع الجسم: عادي أو أدق.","يبدأ المقطع من: الرمية كاملة، أو من السحب أو الارتكاز أو التثبيت."]}},
  {"img":"lab-faults","w":1280,"h":800,"pins":[[917,137,162,40],[917,236,336,324],[917,588,336,76],[917,700,336,48]],"en":{"h":"Labeller: verdict, faults and notes","p":"This panel is on the right of every Labeller tab. Everything is kept on this device as you go.","l":["Verdict: Good shot or Fault.","Tap each fault you saw.","A note to the archer about this shot.","Link the clip to the arrow it shows, so it appears next to that arrow."]},"ar":{"h":"المُعلِّم: الحكم والأخطاء والملاحظات","p":"هذه اللوحة موجودة في كل تبويب. كل شيء يُحفظ على هذا الجهاز أولاً بأول.","l":["الحكم: رمية جيدة أو خطأ.","المس كل خطأ رأيته.","ملاحظة للرامي عن هذه الرمية.","اربط المقطع بالسهم الذي يظهره ليظهر بجانب ذلك السهم."]}},
  { img: "settings", pinsAr: [[26,447,334,62],[26,371,334,62],[258,10,64,34]], pins: [[16,422,334,62],[16,346,334,62],[52,12,50,32]],
    en: { h: "Settings, backup and language", p: "Open it with the cog at the top.", l: ["Backup & Restore: download your data so a cleared browser can't lose it.", "Security: lock the app with a PIN.", "The language button (top bar) switches English and العربية at any time."] },
    ar: { h: "الإعدادات والنسخ الاحتياطي واللغة", p: "افتحها بترس الإعدادات في الأعلى.", l: ["النسخ الاحتياطي: نزّل بياناتك حتى لا تضيع إذا مُسح المتصفح.", "الأمان: اقفل التطبيق برقم سري.", "زر اللغة (الشريط العلوي) يبدّل بين English والعربية في أي وقت."] } },
];

const T = {
  en: {
    title: "ERA Lab: tester guide", sub: "Egyptian Recurve Archery coaching app. A 10-minute tour for coaches and archers.",
    toc: ["Get started", "Install", "Coach: tour", "Archer", "Test checklist", "Feedback"],
    start: { h: "Get started", items: [
      ["Open the link", "Open the link you were sent, once, with internet. Always use the same link: each address keeps its own data, so don't switch to a copy of the app."],
      ["Add it to your phone", "iPhone (Safari): Share, then Add to Home Screen. Android (Chrome): the ⋮ menu, then Install app or Add to Home screen. It then works offline."],
      ["Choose your role", "On first open pick I'm a coach or I'm an archer. Coaches can try the app without an account; everything stays on that device. Archers need their coach's invite code."],
      ["This is a test", "Use made-up names, not real athletes, especially children. If something looks wrong, that's useful: tell us."]] },
    install: { h: "Install on your phone", p: "ERA Lab is a web app, so there is nothing to download from an app store. Open the link once with internet, then add it to your Home screen. It then opens like any app and works offline.",
      ios: { h: "iPhone and iPad (Safari)", steps: ["Open the link in Safari.", "Tap the Share button: the square with an arrow pointing up (bottom of the screen on iPhone, top right on iPad).", "Scroll down and tap Add to Home Screen.", "Tap Add. The ERA Lab icon now sits on your Home screen.", "Open ERA Lab from that icon, not from Safari."] },
      android: { h: "Android (Chrome)", steps: ["Open the link in Chrome.", "Tap the ⋮ menu at the top right.", "Tap Install app. If you only see Add to Home screen, tap that.", "Tap Install, then Add if it asks.", "Open ERA Lab from its icon on your Home screen."] },
      notes: ["After installing, open the app once with internet so it saves itself for offline use.", "Use the same link every time. Each address keeps its own data, so a copy of the app at another address starts empty.", "On iPhone, the app on your Home screen has its own storage and does not see what you typed in Safari. Install first, then add your data.", "Notifications on iPhone only work from the Home Screen app."] },
    coachH: "Coach: a tour of the app", coachP: "Five buttons sit at the bottom of every screen: Today, Archers, Range (yellow target), Plan, Video.",
    archer: { h: "Archer: your own app", p: "Your coach gives you an invite code, a link or a QR code. It works once and lasts 24 hours. Your coach then confirms it is you.", steps: [
      "Open ERA Lab on your phone and add it to your Home screen.", "Pick I'm an archer.", "Open your coach's link or QR code, or type the 8-character code. Create your account.", "Four tabs: Range (plot your arrows), Plan (what your coach set), Results (your sessions), Me (account, notifications, leave your coach).", "Your arrows are sent to your coach as you shoot. If you're offline they send later; the app says how many are waiting."],
      note: "Coach side: open an archer's page, choose Send invite, then send the link by WhatsApp, email or any app, or show the QR. It opens ERA Lab on the sign-up page. Needs the cloud sign-in." },
    check: { h: "Test checklist", p: "Tick them off. After each, note what confused you.", coach: "Coaches", archer: "Archers", c: ["Install the app on your Home screen.", "Add a test archer.", "Run a Range session with a few arrows.", "Do an Assess for that archer.", "Create a Plan, then open Settings and download a backup."], a: ["Join your coach with the invite code.", "Plot a few arrows in Range.", "Check your Results and your coach's Plan."] },
    fb: { h: "Feedback", p: "Tell the person who sent you this guide: what confused you, what broke, what you wished it did. A screenshot helps." },
    prev: "Screenshots use made-up archers.", lang: "العربية",
  },
  ar: {
    title: "ERA Lab: دليل المجرّبين", sub: "تطبيق تدريب الرماية المصري (ريكرف). جولة من ١٠ دقائق للمدربين والرماة.",
    toc: ["البدء", "التثبيت", "المدرب: جولة", "الرامي", "قائمة التجربة", "ملاحظاتك"],
    start: { h: "البدء", items: [
      ["افتح الرابط", "افتح الرابط الذي وصلك مرة واحدة والإنترنت متصل. استخدم الرابط نفسه دائماً: كل عنوان يحفظ بياناته وحده، فلا تنتقل إلى نسخة أخرى."],
      ["أضفه إلى هاتفك", "آيفون (Safari): مشاركة ثم «إضافة إلى الشاشة الرئيسية». أندرويد (Chrome): قائمة ⋮ ثم «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». بعدها يعمل بدون إنترنت."],
      ["اختر دورك", "عند أول فتح اختر «أنا مدرب» أو «أنا رامٍ». يمكن للمدرب التجربة بدون حساب؛ تبقى البيانات على الجهاز. الرامي يحتاج رمز دعوة من مدربه."],
      ["هذه تجربة", "استخدم أسماء وهمية وليس رماة حقيقيين، خاصة الأطفال. إذا بدا شيء غريباً فهذا مفيد: أخبرنا."]] },
    install: { h: "التثبيت على هاتفك", p: "ERA Lab تطبيق ويب، فلا حاجة لتنزيله من متجر التطبيقات. افتح الرابط مرة واحدة والإنترنت متصل، ثم أضفه إلى شاشتك الرئيسية. بعدها يفتح كأي تطبيق ويعمل دون إنترنت.",
      ios: { h: "آيفون وآيباد (Safari)", steps: ["افتح الرابط في Safari.", "المس زر المشاركة: المربع الذي يخرج منه سهم لأعلى (أسفل الشاشة في الآيفون، وأعلى اليمين في الآيباد).", "مرّر للأسفل والمس «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).", "المس «إضافة». ستظهر أيقونة ERA Lab على شاشتك الرئيسية.", "افتح ERA Lab من تلك الأيقونة، لا من Safari."] },
      android: { h: "أندرويد (Chrome)", steps: ["افتح الرابط في Chrome.", "المس قائمة ⋮ في الأعلى.", "المس «تثبيت التطبيق» (Install app). وإن ظهرت لك «إضافة إلى الشاشة الرئيسية» فالمسها.", "المس «تثبيت» ثم «إضافة» إن طُلب منك.", "افتح ERA Lab من أيقونته على شاشتك الرئيسية."] },
      notes: ["بعد التثبيت افتح التطبيق مرة واحدة والإنترنت متصل ليحفظ نفسه للعمل دون إنترنت.", "استخدم الرابط نفسه دائماً. كل عنوان يحتفظ ببياناته، فنسخة التطبيق على عنوان آخر تبدأ فارغة.", "في الآيفون، التطبيق على الشاشة الرئيسية له تخزينه الخاص ولا يرى ما كتبته في Safari. ثبّته أولاً ثم أضف بياناتك.", "الإشعارات في الآيفون تعمل فقط من تطبيق الشاشة الرئيسية."] },
    coachH: "المدرب: جولة في التطبيق", coachP: "خمسة أزرار أسفل كل شاشة: اليوم، الرماة، الرمي (الهدف الأصفر)، الخطة، الفيديو.",
    archer: { h: "الرامي: تطبيقك الخاص", p: "يعطيك مدربك رمز دعوة أو رابطاً أو رمز QR. يعمل مرة واحدة ويصلح ٢٤ ساعة. ثم يؤكد مدربك أنك أنت.", steps: [
      "افتح ERA Lab على هاتفك وأضفه إلى الشاشة الرئيسية.", "اختر «أنا رامٍ».", "افتح رابط مدربك أو رمز QR، أو اكتب الرمز المكوّن من ٨ خانات. ثم أنشئ حسابك.", "أربعة تبويبات: الرمي (سجّل أسهمك)، الخطة (ما حدده مدربك)، النتائج (جلساتك)، أنا (الحساب والإشعارات ومغادرة المدرب).", "تُرسل أسهمك لمدربك أثناء الرمي. بدون إنترنت تُرسل لاحقاً، ويُظهر التطبيق عدد ما ينتظر."],
      note: "جهة المدرب: افتح صفحة الرامي واختر «أرسل دعوة» ثم أرسل الرابط عبر واتساب أو البريد أو أي تطبيق، أو اعرض رمز QR. يفتح التطبيق على صفحة إنشاء الحساب. يتطلب تسجيل الدخول السحابي." },
    check: { h: "قائمة التجربة", p: "أنجزها واحدة واحدة. بعد كل مهمة دوّن ما أربكك.", coach: "للمدربين", archer: "للرماة", c: ["ثبّت التطبيق على الشاشة الرئيسية.", "أضف رامياً تجريبياً.", "نفّذ جلسة رمي بعدة أسهم.", "أجرِ تقييماً لهذا الرامي.", "أنشئ خطة، ثم افتح الإعدادات ونزّل نسخة احتياطية."], a: ["انضم إلى مدربك برمز الدعوة.", "سجّل بعض الأسهم في الرمي.", "راجع نتائجك وخطة مدربك."] },
    fb: { h: "ملاحظاتك", p: "أخبر من أرسل لك هذا الدليل: ما الذي أربكك، وما الذي تعطّل، وما الذي تتمنى إضافته. لقطة شاشة تفيد كثيراً." },
    prev: "اللقطات لرماة وهميين.", lang: "English",
  },
};

const CSS = `*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,"Segoe UI",Tahoma,sans-serif;color:#111;background:#f4f4f2}
header{background:#000;color:#fff;padding:56px 20px 22px}header h1{margin:0 0 6px;font-size:28px;letter-spacing:.5px}header p{margin:0;color:#ddd;max-width:640px}
.bar{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid #ddd;display:flex;gap:6px;overflow-x:auto;padding:8px 12px;align-items:center}
.bar a{white-space:nowrap;padding:6px 12px;border-radius:99px;background:#eee;color:#111;text-decoration:none;font-size:14px}.bar button{margin-inline-start:auto;border:2px solid #1a1aff;background:#fff;color:#1a1aff;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer}
main{max-width:980px;margin:0 auto;padding:20px 16px 60px}section{margin:34px 0}h2{font-size:24px;border-bottom:3px solid #000;padding-bottom:6px}
.tips{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.tip{background:#fff;border-radius:12px;padding:14px;border:1px solid #ddd}.tip b{display:block;margin-bottom:4px}
.step{display:flex;gap:22px;align-items:flex-start;background:#fff;border:1px solid #ddd;border-radius:14px;padding:16px;margin:16px 0}
.shot{position:relative;flex:0 0 260px;width:260px;border:1px solid #bbb;border-radius:14px;overflow:hidden;line-height:0}.shot img{width:100%;display:block}
.pin{position:absolute;width:24px;height:24px;transform:translate(-50%,-50%);border-radius:50%;background:#e60023;color:#fff;font:700 13px/24px system-ui;text-align:center;box-shadow:0 0 0 2px #fff}
.card ol.steps{margin:8px 0 0;padding-inline-start:22px}.card ol.steps li{display:list-item;padding:0;margin:8px 0}.card ol.steps li:before{content:none}ul.plain{margin:0;padding-inline-start:20px}ul.plain li{margin:4px 0}.step.wide{flex-direction:column}.shot.wide{flex:none;width:100%;max-width:760px}.step h3{margin:0 0 4px;font-size:20px}.step ol{padding-inline-start:0;list-style:none;margin:10px 0 0}.step li{display:flex;gap:10px;margin:7px 0}.n{flex:0 0 24px;height:24px;border-radius:50%;background:#e60023;color:#fff;font:700 13px/24px system-ui;text-align:center}
.two{display:grid;gap:14px;grid-template-columns:1fr 1fr}.card{background:#fff;border:1px solid #ddd;border-radius:12px;padding:16px}.card ul{margin:8px 0 0;padding:0;list-style:none}.card li{margin:8px 0;padding-inline-start:30px;position:relative}.card li:before{content:"☐";position:absolute;inset-inline-start:0}
.note{background:#fff8d6;border:1px solid #e6d36b;border-radius:10px;padding:10px 14px;margin-top:12px}.small{color:#666;font-size:13px}
@media print{.bar,#langbox{display:none!important}body{background:#fff}header{padding:24px 20px 16px}.step{break-inside:avoid}h2{break-after:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@media(max-width:640px){.step{flex-direction:column;align-items:center}.step>div:last-child{width:100%}.two{grid-template-columns:1fr}}`;

const SCRIPT = `
function setLang(l){document.documentElement.lang=l;document.documentElement.dir=l==='ar'?'rtl':'ltr';
document.querySelectorAll('[data-l]').forEach(e=>e.hidden=e.dataset.l!==l);try{localStorage.setItem('guideLang',l)}catch(e){}}
document.getElementById('lang').onclick=()=>setLang(document.documentElement.lang==='ar'?'en':'ar');
var saved;try{saved=localStorage.getItem('guideLang')}catch(e){}
setLang(saved||((navigator.language||'').startsWith('ar')?'ar':'en'));`;

const BOX = "position:absolute;border:2px solid #e60023;border-radius:6px;box-shadow:0 0 0 1px #fff;box-sizing:border-box";
const NUM = "position:absolute;width:24px;height:24px;transform:translate(-60%,-40%);border-radius:50%;background:#e60023;color:#fff;font:700 13px/24px system-ui;text-align:center;box-shadow:0 0 0 2px #fff";
// Each pin is [x, y, w, h] around a control: a red outline with its number on the corner.
function bake(s, lang) {
  const W = s.w || 375, H = s.h || 812;
  const rtl = lang === "ar", out = resolve(`public/guide/${lang}-${s.img}.png`), tmp = resolve("docs/_bake.html");
  const pins = (rtl && s.pinsAr || s.pins).map(([x, y, w, h], i) => {
    const left = rtl && !s.pinsAr ? W - x - w : x; // Arabic screens are mirrored; a step with its own Arabic list is already in screen coordinates
    return `<div style="${BOX};left:${left}px;top:${y}px;width:${w}px;height:${h}px"></div><span style="${NUM};left:${rtl ? left + 10 : left + w}px;top:${y}px">${i + 1}</span>`;
  }).join("");
  writeFileSync(tmp, `<!DOCTYPE html><body style="margin:0;overflow:hidden"><div style="position:relative;width:${W}px;height:${H}px"><img src="${pathToFileURL(resolve(`public/guide/raw/${lang}-${s.img}.png`))}" style="display:block;width:${W}px;height:${H}px">${pins}</div>`);
  chrome(`--window-size=${W},${H}`, "--force-device-scale-factor=2", `--screenshot=${out}`, pathToFileURL(tmp).href);
  rmSync(tmp);
}
for (const s of coach) for (const lang of ["en", "ar"]) bake(s, lang);

const img = (name, lang, inline) => {
  const f = `public/guide/${lang}-${name}.png`;
  return inline ? `data:image/png;base64,${readFileSync(f).toString("base64")}` : `guide/${lang}-${name}.png`;
};

function render(lang, inline) {
  const t = T[lang], rtl = lang === "ar";
  const shot = (s) => `<div class="shot${s.w ? " wide" : ""}"><img src="${img(s.img, lang, inline)}" alt="${s[lang].h}"></div>`;
  const steps = coach.map((s, i) => `<div class="step${s.w ? " wide" : ""}">${shot(s)}<div><h3>${i + 1}. ${s[lang].h}</h3><div>${s[lang].p}</div><ol>${s[lang].l.map((x, k) => `<li><span class="n">${k + 1}</span><span>${x}</span></li>`).join("")}</ol></div></div>`).join("");
  return `<div data-l="${lang}" ${lang === "en" ? "" : "hidden"}>
<header><h1>${t.title}</h1><p>${t.sub}</p></header>
<div class="bar">${t.toc.map((x, i) => `<a href="#${lang}${i}">${x}</a>`).join("")}</div>
<main>
<section id="${lang}0"><h2>${t.start.h}</h2><div class="tips">${t.start.items.map(([a, b]) => `<div class="tip"><b>${a}</b>${b}</div>`).join("")}</div></section>
<section id="${lang}1"><h2>${t.install.h}</h2><p>${t.install.p}</p><div class="two"><div class="card"><b>${t.install.ios.h}</b><ol class="steps">${t.install.ios.steps.map((x) => `<li>${x}</li>`).join("")}</ol></div><div class="card"><b>${t.install.android.h}</b><ol class="steps">${t.install.android.steps.map((x) => `<li>${x}</li>`).join("")}</ol></div></div><div class="note"><ul class="plain">${t.install.notes.map((x) => `<li>${x}</li>`).join("")}</ul></div></section>
<section id="${lang}2"><h2>${t.coachH}</h2><p>${t.coachP}</p><p class="small">${t.prev}</p>${steps}</section>
<section id="${lang}3"><h2>${t.archer.h}</h2><p>${t.archer.p}</p><ol>${t.archer.steps.map((x) => `<li>${x}</li>`).join("")}</ol><div class="note">${t.archer.note}</div></section>
<section id="${lang}4"><h2>${t.check.h}</h2><p>${t.check.p}</p><div class="two"><div class="card"><b>${t.check.coach}</b><ul>${t.check.c.map((x) => `<li>${x}</li>`).join("")}</ul></div><div class="card"><b>${t.check.archer}</b><ul>${t.check.a.map((x) => `<li>${x}</li>`).join("")}</ul></div></div></section>
<section id="${lang}5"><h2>${t.fb.h}</h2><p>${t.fb.p}</p></section>
</main></div>`;
}

function page(inline, force) {
  const bar = `<div id="langbox" style="position:fixed;top:8px;inset-inline-end:8px;z-index:9"><button id="lang" style="border:2px solid #fff;background:#000;color:#fff;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer">العربية / English</button></div>`;
  return `<!DOCTYPE html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>ERA Lab: tester guide</title><style>${CSS}</style></head><body>${bar}${render("en", inline)}${render("ar", inline)}<script>${force ? SCRIPT.replace(/setLang\(saved\|\|.*\);$/, `setLang('${force}');`) : SCRIPT}</script></body></html>`;
}

writeFileSync("public/guide.html", page(false));
mkdirSync("dist-guide", { recursive: true });
writeFileSync("dist-guide/ERA-Lab-guide.html", page(true));
for (const lang of ["en", "ar"]) { // one PDF per language
  const tmp = resolve(`dist-guide/_pdf-${lang}.html`);
  writeFileSync(tmp, page(true, lang));
  chrome("--no-pdf-header-footer", `--print-to-pdf=${resolve(`dist-guide/ERA-Lab-guide-${lang}.pdf`)}`, pathToFileURL(tmp).href);
  rmSync(tmp);
}
console.log("ok");
