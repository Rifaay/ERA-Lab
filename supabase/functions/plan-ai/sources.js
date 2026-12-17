// The source library the planning AI may cite. Each entry was read (abstract at least) by ERA Lab's maker; the AI may cite
// only these ids, and a citation to anything else is thrown away in draft.js. `says` is the claim as the source states it.
// strength: strong (large meta-analysis), moderate (systematic review or meta-analysis), weak (narrative, descriptive,
// consensus statement, or evidence the source itself calls low quality). archery: studied archers.
// unread: listed so the coach sees the intended reference, but NOT yet read and extracted: never offered to the AI.
// shortcut: abstract-level only; read the full texts and the World Archery manuals before calling a claim "verified".
export const SOURCES = [
  // ── Periodization models ──
  { id: "issurin2015", tier: "A", strength: "moderate", archery: false, cite: "Issurin VB. Benefits and limitations of block periodized training approaches to athletes' preparation: a review. Sports Med 2015", design: "narrative review, 28 studies of multi-targeted block training",
    says: "Multi-targeted block periodization beat traditional plans in endurance, team, dual sports and strength/power; concentrated single-ability blocks suit disciplines needing one fitness component, not sport-specific peaks that need many abilities." },
  { id: "molmen2019", tier: "A", strength: "weak", archery: false, cite: "Mølmen KS et al. Block periodization of endurance training: a systematic review and meta-analysis. Open Access J Sports Med 2019", design: "meta-analysis, 6 pooled studies, mean PEDro 3.7/10",
    says: "Block periodization gave small advantages over traditional for VO2max (SMD 0.40) and Wmax (0.28) in trained endurance athletes, from small, low-quality studies." },
  { id: "galan2023", tier: "A", strength: "moderate", archery: false, cite: "Galán-Rioja MA et al. Training periodization, intensity distribution, and volume in trained cyclists: a systematic review. Int J Sports Physiol Perform 2023", design: "systematic review, 7 studies",
    says: "No evidence favors a specific periodization model over 8 to 12 weeks in trained cyclists; few studies examine whole seasons." },
  { id: "moesgaard2022", tier: "A", strength: "moderate", archery: false, cite: "Moesgaard L et al. Effects of periodization on strength and muscle hypertrophy in volume-equated resistance training programs. Sports Med 2022", design: "meta-analysis, 35 studies",
    says: "Periodized resistance training beat non-periodized for maximal strength (ES 0.31); undulating beat linear in trained people; hypertrophy did not differ." },
  { id: "zhang2026", tier: "A", strength: "moderate", archery: false, cite: "Zhang Z et al. Comparison of linear and undulating periodization resistance training on athletic capacities and health promotion. Front Public Health 2026", design: "meta-analysis, 29 studies",
    says: "Linear and undulating periodization had comparable effects on athletic capacity and body composition." },
  { id: "gonzalezrave2022", tier: "A", strength: "weak", archery: false, cite: "González-Ravé JM et al. Reverse periodization for improving sports performance: a systematic review. Sports Med Open 2022", design: "systematic review, 11 studies, 200 athletes, mean PEDro 4.9",
    says: "Reverse periodization was no more effective than traditional or block periodization." },
  // ── Tapering ──
  { id: "bosquet2007", tier: "A", strength: "strong", archery: false, cite: "Bosquet L et al. Effects of tapering on performance: a meta-analysis. Med Sci Sports Exerc 2007", design: "meta-analysis, 27 studies",
    says: "The best taper lasted 2 weeks, cut volume exponentially by 41 to 60 percent, and left intensity and frequency unchanged." },
  { id: "wang2023", tier: "A", strength: "moderate", archery: false, cite: "Wang Z et al. Effects of tapering on performance in endurance athletes: a systematic review and meta-analysis. PLoS ONE 2023", design: "meta-analysis, 14 studies",
    says: "A taper of up to 21 days with volume cut progressively by 41 to 60 percent and intensity and frequency kept improved time-trial performance; pre-taper overload added to the effect." },
  // ── Load and injury ──
  { id: "drew2016", tier: "A", strength: "moderate", archery: false, cite: "Drew MK, Finch CF. The relationship between training load and injury, illness and soreness: a systematic and literature review. Sports Med 2016", design: "systematic review, 35 studies",
    says: "Moderate evidence links training load to injury and illness; avoid acute spikes in load and keep monitoring for at least 4 weeks after one." },
  { id: "gabbett2016", tier: "A", strength: "weak", archery: false, cite: "Gabbett TJ. The training-injury prevention paradox. Br J Sports Med 2016", design: "narrative model paper",
    says: "Rapid increases in load, more than high load itself, are linked to non-contact injury; well-built chronic load protects; the acute:chronic ratio is proposed as a monitoring tool." },
  { id: "qin2025", tier: "A", strength: "weak", archery: false, cite: "Qin W et al. Acute to chronic workload ratio for predicting sports injury risk: a systematic review and meta-analysis. BMC Sports Sci Med Rehabil 2025", design: "meta-analysis, 22 cohort studies, heterogeneous",
    says: "The acute:chronic ratio is associated with injury risk but should be used with caution; injury incidence was lowest at 0.8 to 1.3, with a very wide uncertainty." },
  { id: "salamh2025", tier: "A", strength: "moderate", archery: false, cite: "Salamh PA et al. Risk factors associated with new onset of shoulder pain and injury among the athletic population: a systematic review. Int J Sports Phys Ther 2025", design: "systematic review, 19 papers, overhead athletes (not archers)",
    says: "Range of motion, reduced strength, previous injury and training load were the main risk factors for shoulder pain in overhead athletes; training load should be monitored and adapted." },
  { id: "bourdon2017", tier: "A", strength: "weak", archery: false, cite: "Bourdon PC et al. Monitoring athlete training loads: consensus statement. Int J Sports Physiol Perform 2017", design: "expert consensus statement",
    says: "Frames how internal and external loads are monitored in practice and why." },
  // ── Archery ──
  { id: "jogi2024", tier: "A", strength: "moderate", archery: true, cite: "Jogi R et al. Effect of physical training on target accuracy of archer athletes: a systematic review. J Bodyw Mov Ther 2024", design: "systematic review, 10 studies, 257 archers, 3 RCTs",
    says: "Strengthening, stretching, plyometric, drill and circuit training improved archers' accuracy; most work was on the upper limb and general fitness." },
  { id: "subramaniam2026", tier: "A", strength: "moderate", archery: true, cite: "Subramaniam A et al. Systematic review of exercise interventions in archery: injury management and performance outcomes. Phys Educ Theory Methodol 2026", design: "systematic review, 15 studies, no meta-analysis",
    says: "Core stability, circuit, strength and archery-specific work improved postural stability, strength and accuracy, with indirect injury-prevention benefits; injury outcomes were rarely measured directly." },
  { id: "dolgova2018", tier: "A", strength: "weak", archery: true, cite: "Dolgova NO. The main requirements for annual archers' training course. Sumy State University repository 2018", design: "descriptive, no control group",
    says: "The archer's year is built as preparatory, competitive and transition periods; volume and intensity vary by period and the competition results shape the next course." },
  { id: "antonova2020", tier: "A", strength: "weak", archery: true, cite: "Antonova K et al. Effectiveness of the performances of highly qualified archers of Ukraine in different options for building annual training 2007-2018. Sci J Natl Pedagog Dragomanov Univ 2020", design: "descriptive, national team years compared, no control",
    says: "National-team years built around control, qualifying or mixed competitions led to different results; no causal test." },
  // ── Intended, not yet read ──
  { id: "wa_level1", tier: "B", unread: true, cite: "World Archery Coach's Manual, Level 1 (extranet.worldarchery.sport)" },
  { id: "wa_level2", tier: "B", unread: true, cite: "World Archery Coach's Manual, Level 2 (extranet.worldarchery.sport)" },
  { id: "bompa", tier: "C", unread: true, cite: "Bompa T, Buzzichelli C. Periodization: Theory and Methodology of Training" },
  { id: "issurin2008", tier: "C", unread: true, cite: "Issurin VB. Block Periodization: Breakthrough in Sport Training" },
];

export const CITABLE = SOURCES.filter((s) => !s.unread);
export const byId = Object.fromEntries(SOURCES.map((s) => [s.id, s]));
