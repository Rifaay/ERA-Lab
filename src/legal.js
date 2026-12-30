// Privacy policy, terms of use and cookie policy, in both languages. Written from what the code does (see
// "PRIVACY - data map.md" in the Coaching Service folder); update both together when the app starts keeping something new.
export const UPDATED = "2026-12-30";

export const legal = {
  en: {
    title: "Privacy and terms",
    updated: "Last updated {date}",
    sections: [
      { h: "Who runs ERA Lab", p: [
        "ERA Lab is an archery coaching tool made by Ahmed Rifaay (Egyptian Recurve Archery). It is used by coaches to plan training, record range sessions, review video and assess their archers.",
        "Questions about your data go to the coach who uses ERA Lab with you, or to Ahmed Rifaay through github.com/Rifaay.",
      ]},
      { h: "What is kept", p: [
        "Archer profiles (name, birth date, gender, discipline, stage, coach notes), training sessions with arrow scores and positions, assessments, plans, goals, check-ins, attendance (who came to practice and when) and short video review records (clip name, verdict, faults, hold time).",
        "ERA Lab never stores video on a server. Clips filmed in ERA Lab are kept whole in the browser's storage on the coach's device until the coach saves or shares them; other footage stays in the coach's own folders. Deleting an archer deletes their clips on that device. Voice notes the coach records on a clip are kept the same way: on that device only, never uploaded and not in the backup.",
      ]},
      { h: "Where it is kept", p: [
        "On the coach's device, in the browser's own storage. Athlete records never leave the device unless the coach downloads a backup file or turns on the cloud copy.",
        "Cloud copy (optional): when a coach signs in, records are copied to that coach's private database on Supabase (servers in the European Union) so the coach's phone and computer stay in step. Only that coach can read them, after signing in with a password and a code from an authenticator app. Account emails (confirming the address, resetting the password) are sent through Resend. Archer accounts (optional, aged 18 or over only): an archer who joins with their coach's invite code plots on their own phone, and the range sessions they plot are copied to Supabase, where only that archer and that coach can read them. Video leaves the archer's phone only during an online session, as described next.",
        "Online sessions (optional, for linked archers aged 18 or over): while both are in the session, the coach and the archer see and hear each other live. When the coach starts a recording, the archer's phone films without sound and sends the clip to the coach's device, where it is kept like any other clip. The live picture and sound are not recorded.",
        "Archers under 18, or with no birth date entered, and everything recorded about them, are never copied to the cloud. They stay on the coach's device.",
      ]},
      { h: "Who else receives something", p: [
        "GitHub Pages hosts the app's code. It receives the visitor's internet address, as every website host does, and no archer data.",
        "Google Fonts provides the typefaces. It receives the device's internet address and which font is requested, and no archer data.",
        "Supabase and Resend when the cloud copy is on, as described above. Supabase also receives problem reports.",
        "Cloudflare, only during an online session: it receives both devices' internet addresses, to help them find each other. When they can't connect directly, the call and the clips pass through its relay. They are encrypted between the two devices, so Cloudflare can't watch them, and it doesn't store them. In a direct connection, the two devices see each other's internet address. Supabase passes on the messages that start the session and doesn't store them.",
        "Problem reports: when the app crashes, or when you send a report, ERA Lab sends its maker (stored on Supabase) the error, the screen, the spot you pointed at, the app version, the browser type and what you wrote. It adds no account name and no archer records, so please write no names in it.",
        "There is no advertising, no analytics and no selling or sharing of data with anyone else.",
      ]},
      { h: "Your rights", p: [
        "You can ask the coach to show you, correct or delete what is kept about you. Deleting an archer in ERA Lab removes their profile and every record about them from the device and, at the next sync, from the cloud copy.",
        "A coach can delete their whole cloud copy at any time in Settings → Cloud copy.",
        "For archers under 18, a parent or guardian exercises these rights and must give written consent before the coach records their data.",
      ]},
      { h: "How long it is kept", p: [
        "Until the coach deletes it. Nothing is deleted automatically. Backup files the coach downloads must be deleted separately.",
      ]},
      { h: "Cookies", p: [
        "ERA Lab sets no cookies and uses no tracking. It uses the browser's storage only to keep the coach's own data and settings on the device, and, when the cloud copy is on, the sign-in session. This storage is necessary for the app to work and is never used to follow anyone across websites.",
      ]},
      { h: "Terms of use", p: [
        "ERA Lab is provided free, as it is, without any guarantee. The coach is responsible for the data they record, for having permission to record it, and for keeping backups.",
        "Training advice in ERA Lab supports a qualified coach's judgement. It is not medical advice.",
        "Do not use ERA Lab to record anyone without their permission, or a guardian's permission for a child.",
        "These terms are governed by the laws of the Arab Republic of Egypt, including Personal Data Protection Law No. 151 of 2020.",
      ]},
    ],
  },
  ar: {
    title: "الخصوصية والشروط",
    updated: "آخر تحديث {date}",
    sections: [
      { h: "من يدير ERA Lab", p: [
        "ERA Lab أداة لتدريب الرماية من إعداد أحمد رفاعي (الرماية المصرية بالقوس المنحني). يستخدمها المدربون لتخطيط التدريب وتسجيل جلسات الميدان ومراجعة الفيديو وتقييم الرماة.",
        "للاستفسار عن بياناتك تواصل مع المدرب الذي يستخدم ERA Lab معك، أو مع أحمد رفاعي عبر github.com/Rifaay.",
      ]},
      { h: "ما الذي يُحفظ", p: [
        "ملفات الرماة (الاسم، تاريخ الميلاد، الجنس، التخصص، المرحلة، ملاحظات المدرب)، وجلسات التدريب بنتائج الأسهم ومواضعها، والتقييمات والخطط والأهداف والمتابعات، وسجل الحضور (من حضر التدريب ومتى)، وسجلات مختصرة لمراجعة الفيديو (اسم المقطع، الحكم، الأخطاء، زمن الثبات).",
        "لا يخزّن ERA Lab الفيديو على أي خادم أبداً. المقاطع المصوّرة في ERA Lab تُحفظ كاملة في تخزين المتصفح على جهاز المدرب حتى يحفظها أو يشاركها؛ وباقي اللقطات تبقى في مجلدات المدرب. حذف الرامي يحذف مقاطعه من ذلك الجهاز. والملاحظات الصوتية التي يسجلها المدرب على مقطع تُحفظ بالطريقة نفسها: على ذلك الجهاز فقط، ولا تُرفع ولا تدخل في النسخة الاحتياطية.",
      ]},
      { h: "أين تُحفظ", p: [
        "على جهاز المدرب، في مساحة التخزين الخاصة بالمتصفح. لا تخرج سجلات الرماة من الجهاز إلا إذا نزّل المدرب نسخة احتياطية أو فعّل النسخة السحابية.",
        "النسخة السحابية (اختيارية): عند تسجيل دخول المدرب تُنسخ السجلات إلى قاعدة بيانات خاصة به على Supabase (خوادم في الاتحاد الأوروبي) ليبقى هاتفه وحاسوبه متطابقين. لا يقرؤها غيره، بعد الدخول بكلمة مرور ورمز من تطبيق مصادقة. تُرسل رسائل الحساب (تأكيد البريد وإعادة تعيين كلمة المرور) عبر Resend. حسابات الرماة (اختيارية، لمن بلغ ١٨ سنة فقط): الرامي الذي ينضم برمز دعوة مدربه يسجّل على هاتفه، وتُنسخ جلسات الميدان التي يسجّلها إلى Supabase حيث لا يقرؤها إلا هو ومدربه. لا يغادر الفيديو هاتف الرامي إلا أثناء جلسة عبر الإنترنت، كما يلي.",
        "الجلسات عبر الإنترنت (اختيارية، للرماة المرتبطين بمدربهم ممن بلغوا ١٨ سنة): ما دام الطرفان في الجلسة يرى المدرب والرامي أحدهما الآخر ويسمعه مباشرة. وعندما يبدأ المدرب التصوير يصوّر هاتف الرامي دون صوت ويرسل المقطع إلى جهاز المدرب، فيُحفظ هناك كأي مقطع آخر. أما الصورة والصوت المباشران فلا يُسجَّلان.",
        "الرماة تحت ١٨ سنة، أو من لم يُدخل تاريخ ميلادهم، وكل ما سُجّل عنهم، لا يُنسخون إلى السحابة أبداً ويبقون على جهاز المدرب.",
      ]},
      { h: "من يتلقى شيئاً آخر", p: [
        "تستضيف GitHub Pages شيفرة التطبيق، وتتلقى عنوان الإنترنت للزائر كأي استضافة، ولا تتلقى بيانات الرماة.",
        "توفر Google Fonts الخطوط، وتتلقى عنوان الإنترنت للجهاز والخط المطلوب، ولا تتلقى بيانات الرماة.",
        "Supabase وResend عند تفعيل النسخة السحابية كما سبق. وتتلقى Supabase أيضاً بلاغات المشاكل.",
        "Cloudflare، أثناء الجلسة عبر الإنترنت فقط: تتلقى عنواني الإنترنت للجهازين لتساعدهما على الوصول أحدهما إلى الآخر. وإذا تعذّر الاتصال المباشر تمر المكالمة والمقاطع عبر خادم الترحيل لديها مشفّرة بين الجهازين، فلا تستطيع مشاهدتها ولا تخزّنها. وفي الاتصال المباشر يرى كل جهاز عنوان الإنترنت للجهاز الآخر. وتمرر Supabase رسائل بدء الجلسة ولا تخزّنها.",
        "بلاغات المشاكل: عند تعطل التطبيق، أو عند إرسالك بلاغاً، يرسل ERA Lab إلى صانعه (ويُحفظ على Supabase) الخطأ والشاشة والمكان الذي أشرت إليه وإصدار التطبيق ونوع المتصفح وما كتبته. لا يضيف اسم الحساب ولا سجلات الرماة، فمن فضلك لا تكتب أسماء فيه.",
        "لا إعلانات ولا تحليلات، ولا بيع أو مشاركة للبيانات مع أي جهة أخرى.",
      ]},
      { h: "حقوقك", p: [
        "يمكنك أن تطلب من المدرب أن يريك ما يُحفظ عنك أو يصححه أو يحذفه. حذف رامٍ في ERA Lab يزيل ملفه وكل سجلاته من الجهاز، ومن النسخة السحابية عند المزامنة التالية.",
        "يمكن للمدرب حذف نسخته السحابية كاملة في أي وقت من الإعدادات ← النسخة السحابية.",
        "للرماة تحت ١٨ سنة يمارس ولي الأمر هذه الحقوق، ويجب أن يوافق كتابةً قبل أن يسجل المدرب بياناتهم.",
      ]},
      { h: "مدة الحفظ", p: [
        "حتى يحذفها المدرب. لا يُحذف شيء تلقائياً. ملفات النسخ الاحتياطية التي ينزّلها المدرب تُحذف بشكل منفصل.",
      ]},
      { h: "ملفات تعريف الارتباط (الكوكيز)", p: [
        "لا يضع ERA Lab أي ملفات تعريف ارتباط ولا يستخدم أي تتبع. يستخدم مساحة تخزين المتصفح فقط لحفظ بيانات المدرب وإعداداته على الجهاز، وجلسة الدخول عند تفعيل النسخة السحابية. هذا التخزين ضروري لعمل التطبيق ولا يُستخدم أبداً لتتبع أي شخص عبر المواقع.",
      ]},
      { h: "شروط الاستخدام", p: [
        "يُقدَّم ERA Lab مجاناً كما هو دون أي ضمان. المدرب مسؤول عن البيانات التي يسجلها، وعن الحصول على الإذن بتسجيلها، وعن الاحتفاظ بنسخ احتياطية.",
        "توصيات التدريب في ERA Lab تدعم تقدير مدرب مؤهل، وليست نصيحة طبية.",
        "لا تستخدم ERA Lab لتسجيل أي شخص دون إذنه، أو إذن ولي الأمر للطفل.",
        "تخضع هذه الشروط لقوانين جمهورية مصر العربية، ومنها قانون حماية البيانات الشخصية رقم ١٥١ لسنة ٢٠٢٠.",
      ]},
    ],
  },
};
