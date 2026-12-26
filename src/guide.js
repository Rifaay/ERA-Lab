// The help page, for the coach and for the archer's own app, in both languages. Each topic: a heading and its steps.
// Button names are written as the app shows them; change them here when a button is renamed.
const install = {
  en: { h: "Put ERA Lab on your phone", p: [
    "iPhone or iPad: open the link in Safari, tap Share, then Add to Home Screen.",
    "Android: open the link in Chrome, tap the ⋮ menu, then Install app or Add to Home screen.",
    "Open it once with internet. After that it also works offline.",
    "Always use the same link: another address, or another browser, starts empty.",
  ] },
  ar: { h: "ضع ERA Lab على هاتفك", p: [
    "آيفون أو آيباد: افتح الرابط في Safari، واضغط مشاركة، ثم «إضافة إلى الشاشة الرئيسية».",
    "أندرويد: افتح الرابط في Chrome، واضغط قائمة ⋮، ثم «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
    "افتحه مرة واحدة مع اتصال بالإنترنت. بعدها يعمل بدون إنترنت أيضاً.",
    "استخدم الرابط نفسه دائماً: أي عنوان آخر أو متصفح آخر يبدأ فارغاً.",
  ] },
};
const plot = {
  en: ["Press on the target, slide the cross to the hole, then lift. The arrow is scored where you lift.", "Miss records an arrow off the target. Undo takes back the last arrow.", "To move an arrow, tap it, then press where it belongs.",
    "Tap Finish session, check it, then Save session. If you leave in the middle, your arrows are kept and you can continue."],
  ar: ["اضغط على الهدف، وحرّك العلامة إلى الثقب، ثم ارفع إصبعك. يُحتسب السهم حيث ترفع.", "«خارج الهدف» يسجّل سهماً لم يصب الهدف. «تراجع» يلغي آخر سهم.", "لنقل سهم، اضغط عليه ثم اضغط على مكانه الصحيح.",
    "اضغط «إنهاء الجلسة» وراجعها ثم «حفظ الجلسة». إن خرجت في المنتصف تبقى أسهمك ويمكنك المتابعة."],
};

export const guide = {
  en: {
    title: "Help", sub: "Short steps for each part of the app",
    coach: [
      { h: "Add an archer", p: ["Open Archers and tap Add an archer.", "Write the name and birth date, choose gender and discipline, then tap Save profile.", "The birth date sets the World Archery category."] },
      { h: "Score a session", p: ["Open Range, choose who is shooting, then the distance and the target face.", ...plot.en, "The session then shows in the archer's Sessions, Stats and Report."] },
      { h: "Shoot a match", p: ["On Range, choose Match instead of Session.", "The opponent is the computer or a person.", "After each set of a match against a person, type the opponent's total."] },
      { h: "Let an archer use their own phone", p: ["Open the archer's page and find Archer's own app, then tap Send invite.", "They scan the code or open the link, and create an account. The code lasts 24 hours and works once.", "You then see their arrows live. Only archers aged 18 or over can have their own app."] },
      { h: "Plan a season", p: ["Open Plan and tap New plan. Choose who it is for and the season.", "Add the competitions, build the season, then tap Archers & send to choose who follows it.", "Archers with their own app get the week you send them."] },
      { h: "Record and review video", p: ["Tap Record shot on Range, or open Video to record or import clips.", "Tap a clip to mark it Good shot or Fault. Analyse opens the full review.", "Clips stay on this phone only. Save them to the device so they are not lost."] },
      { h: "Make a report", p: ["Open the archer's page and tap Report.", "Choose the period and what to include, then save it as a PDF."] },
      { h: "Keep your data safe", p: ["In Coach profile, open Backup & Restore and download a backup after each coaching day.", "Records of archers aged 18 or over also have a cloud copy. For archers under 18, or with no birth date, nothing is uploaded: the backup file is their only copy.", "Video is in neither. Save clips to the device.", "Device lock under Security asks for a PIN when the app opens."] },
      install.en,
      { h: "Something is wrong", p: ["Rest two fingers on any screen for a second to report a problem.", "Coach profile › Problems lists errors on this device. The error report holds no archer data."] },
    ],
    archer: [
      { h: "Shoot a session", p: ["Tap Range, then set the distance and the target face.", ...plot.en] },
      { h: "What your coach sees", p: ["Each arrow you plot is sent to your coach as you shoot.", "The top of the screen says Sent to coach, or how many are still to send. Without internet they wait on this phone and go later.", "Your coach can watch live and send you short notes."] },
      { h: "Your plan and results", p: ["Plan shows the weeks your coach sent you, with the arrows for each day.", "Results shows your sessions, your scores and where your arrows land."] },
      { h: "Your equipment", p: ["In Me, open Equipment and save your bow and arrows.", "When you change something, choose New setup. The old one stays in History."] },
      { h: "Notifications and lock", p: ["In Me, open Notifications to hear about a new plan or a note. On iPhone, add ERA Lab to the Home Screen first.", "Device lock asks for a PIN when the app opens."] },
      install.en,
      { h: "Something is wrong", p: ["Rest two fingers on any screen for a second, or tap Report a problem in Me."] },
    ],
  },
  ar: {
    title: "المساعدة", sub: "خطوات قصيرة لكل جزء من التطبيق",
    coach: [
      { h: "أضف رامياً", p: ["افتح «الرماة» واضغط «أضف رامياً».", "اكتب الاسم وتاريخ الميلاد، واختر الجنس والتخصص، ثم اضغط «حفظ الملف».", "تاريخ الميلاد يحدد فئة الاتحاد الدولي."] },
      { h: "سجّل جلسة", p: ["افتح «الميدان» واختر من يرمي، ثم المسافة ووجه الهدف.", ...plot.ar, "تظهر الجلسة بعدها في جلسات الرامي وإحصاءاته وتقريره."] },
      { h: "العب مباراة", p: ["في «الميدان» اختر «مباراة» بدلاً من «تدريب».", "المنافس هو الحاسوب أو شخص.", "بعد كل مجموعة أمام شخص، اكتب مجموع المنافس."] },
      { h: "دع الرامي يستخدم هاتفه", p: ["افتح صفحة الرامي وابحث عن «تطبيق الرامي الخاص»، ثم اضغط «أرسل دعوة».", "يمسح الرمز أو يفتح الرابط وينشئ حساباً. الرمز يصلح ٢٤ ساعة ولمرة واحدة.", "بعدها ترى أسهمه مباشرة. التطبيق الخاص متاح لمن بلغ ١٨ سنة فقط."] },
      { h: "خطط لموسم", p: ["افتح «الخطة» واضغط «خطة جديدة». اختر لمن هي والموسم.", "أضف البطولات وابنِ الموسم، ثم اضغط «الرماة والإرسال» لتختار من يتبعها.", "من لديه تطبيقه الخاص يصله الأسبوع الذي ترسله."] },
      { h: "صوّر وراجع الفيديو", p: ["اضغط «صوّر الرمية» في «الميدان»، أو افتح «الفيديو» للتصوير أو الاستيراد.", "اضغط على المقطع لتحدد «رمية جيدة» أو «خطأ». «حلّل» يفتح المراجعة الكاملة.", "المقاطع تبقى على هذا الهاتف فقط. احفظها على الجهاز حتى لا تضيع."] },
      { h: "أنشئ تقريراً", p: ["افتح صفحة الرامي واضغط «التقرير».", "اختر الفترة وما يتضمنه، ثم احفظه بصيغة PDF."] },
      { h: "احفظ بياناتك", p: ["في «ملف المدرب» افتح «النسخ الاحتياطي» ونزّل نسخة بعد كل يوم تدريب.", "سجلات الرماة من ١٨ سنة فأكثر لها نسخة سحابية أيضاً. أما من هم دون ١٨ سنة أو بلا تاريخ ميلاد فلا يُرفع لهم شيء: ملف النسخة الاحتياطية هو نسختهم الوحيدة.", "الفيديو ليس في أي منهما. احفظ المقاطع على الجهاز.", "«قفل الجهاز» في «الأمان» يطلب رمز PIN عند فتح التطبيق."] },
      install.ar,
      { h: "هناك مشكلة", p: ["ضع إصبعين على أي شاشة لمدة ثانية للإبلاغ عن مشكلة.", "«ملف المدرب» ثم «المشكلات» يعرض أخطاء هذا الجهاز. التقرير لا يحتوي بيانات الرماة."] },
    ],
    archer: [
      { h: "ارمِ جلسة", p: ["اضغط «الميدان»، ثم حدد المسافة ووجه الهدف.", ...plot.ar] },
      { h: "ما يراه مدربك", p: ["كل سهم تسجّله يُرسل إلى مدربك وأنت ترمي.", "أعلى الشاشة مكتوب «أُرسل للمدرب» أو عدد ما بقي للإرسال. بدون إنترنت تنتظر على هذا الهاتف وتُرسل لاحقاً.", "يستطيع مدربك المتابعة مباشرة وإرسال ملاحظات قصيرة."] },
      { h: "خطتك ونتائجك", p: ["«الخطة» تعرض الأسابيع التي أرسلها مدربك وأسهم كل يوم.", "«النتائج» تعرض جلساتك ونتائجك وأين تقع أسهمك."] },
      { h: "معداتك", p: ["في «أنا» افتح «المعدات» واحفظ قوسك وسهامك.", "عند تغيير شيء اختر «إعداد جديد». يبقى القديم في السجل."] },
      { h: "الإشعارات والقفل", p: ["في «أنا» افتح «الإشعارات» لتعرف بخطة جديدة أو ملاحظة. على آيفون أضف ERA Lab إلى الشاشة الرئيسية أولاً.", "«قفل الجهاز» يطلب رمز PIN عند فتح التطبيق."] },
      install.ar,
      { h: "هناك مشكلة", p: ["ضع إصبعين على أي شاشة لمدة ثانية، أو اضغط «أبلغ عن مشكلة» في «أنا»."] },
    ],
  },
};
