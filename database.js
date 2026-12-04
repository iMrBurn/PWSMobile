const DEFAULT_DATABASE = {
  meta: {
    name: "PWS Mobile — Univers Complet v1.0",
    author: "iMrBurn",
    description: "Base complète avec fédérations concurrentes, agents libres, diffuseurs TV et types de matchs."
  },
  matchTypes: [
    { id: "1v1", name: "Match Simple (1v1)", prestigeBonus: 0, injuryRisk: 5 },
    { id: "triple", name: "Triple Threat", prestigeBonus: 3, injuryRisk: 8 },
    { id: "tag", name: "Tag Team (2v2)", prestigeBonus: 2, injuryRisk: 6 },
    { id: "hardcore", name: "No DQ / Extreme Rules", prestigeBonus: 6, injuryRisk: 18 },
    { id: "cage", name: "Steel Cage Match", prestigeBonus: 8, injuryRisk: 15 },
    { id: "ladder", name: "Ladder Match", prestigeBonus: 10, injuryRisk: 22 },
    { id: "ironman", name: "Iron Man (30 min)", prestigeBonus: 9, injuryRisk: 14 }
  ],
  broadcasters: [
    { id: "yt", name: "PWS Network / YouTube", minRep: 0, weeklyPay: 200000, reach: 1.0 },
    { id: "cable", name: "EuroSport Action TV", minRep: 45, weeklyPay: 1200000, reach: 1.35 },
    { id: "prime", name: "Global Prime Streaming", minRep: 65, weeklyPay: 3500000, reach: 1.8 },
    { id: "ppv_world", name: "World PPV Distributing", minRep: 75, weeklyPay: 6000000, reach: 2.3 }
  ],
  rivalPromotions: [
    { id: "fed_apex", name: "APEX Championship Wrestling", abbr: "APEX", reputation: 78, style: "Sport-Entertainment" },
    { id: "fed_njp", name: "Strong Style Syndicate", abbr: "SSS", reputation: 72, style: "Pure Puroresu" },
    { id: "fed_ecw", name: "Underground Hardcore League", abbr: "UHL", reputation: 48, style: "Hardcore" }
  ],
  starterRoster: [
    {
      ringName: "Alex Mercer", realName: "Alexandre Mercier", gimmick: "The Apex Technician",
      finisher: "Mercer Lock", age: 29, alignment: "Face", style: "Technicien", role: "Wrestler",
      inRing: 84, psychology: 82, charisma: 76, mic: 74, stamina: 85, popularity: 68, morale: 85,
      contract: { type: "exclusive", pay: 450000, weeksLeft: 36 }
    },
    {
      ringName: "Damian Vance", realName: "Damien Vasseur", gimmick: "Le Roi Sans Couronne",
      finisher: "Vance Driver", age: 32, alignment: "Heel", style: "Powerhouse", role: "Wrestler",
      inRing: 79, psychology: 85, charisma: 86, mic: 88, popularity: 74, morale: 80,
      contract: { type: "exclusive", pay: 520000, weeksLeft: 32 }
    },
    {
      ringName: "Kaito Blaze", realName: "Kaito Takahashi", gimmick: "Aerial Phoenix",
      finisher: "Phoenix 630", age: 25, alignment: "Face", style: "High-flyer", role: "Wrestler",
      inRing: 88, psychology: 72, charisma: 79, mic: 64, popularity: 62, morale: 90,
      contract: { type: "exclusive", pay: 380000, weeksLeft: 40 }
    },
    {
      ringName: "Viktor Korolev", realName: "Viktor Korolev", gimmick: "The Iron Hammer",
      finisher: "Siberian Lariat", age: 34, alignment: "Heel", style: "Brawler", role: "Wrestler",
      inRing: 76, psychology: 78, charisma: 72, mic: 70, popularity: 58, morale: 78,
      contract: { type: "ppa", pay: 280000, weeksLeft: 20 }
    },
    {
      ringName: "Lucas Sterling", realName: "Lucas Sterling", gimmick: "Golden Boy",
      finisher: "Sterling Cutter", age: 27, alignment: "Heel", style: "Showman", role: "Wrestler",
      inRing: 75, psychology: 76, charisma: 84, mic: 85, popularity: 60, morale: 82,
      contract: { type: "ppa", pay: 250000, weeksLeft: 24 }
    },
    {
      ringName: "Marcus Cole", realName: "Marc Colin", gimmick: "The Veteran Road Agent",
      finisher: "Cole Breaker", age: 44, alignment: "Face", style: "Technicien", role: "Road Agent",
      inRing: 65, psychology: 92, charisma: 75, mic: 80, popularity: 55, morale: 90,
      contract: { type: "exclusive", pay: 300000, weeksLeft: 48 }
    }
  ],
  freeAgents: [
    {
      ringName: "El Fénix Negro", realName: "Mateo Ruiz", gimmick: "Luchador Mystique",
      finisher: "La Caída del Fénix", age: 26, alignment: "Face", style: "High-flyer", role: "Wrestler",
      inRing: 86, psychology: 74, charisma: 81, mic: 60, popularity: 64, morale: 80,
      askingPay: 360000
    },
    {
      ringName: "Brutus Kane", realName: "Bruno Kervadec", gimmick: "Le Colosse",
      finisher: "Chokeslam Apocalypse", age: 35, alignment: "Heel", style: "Powerhouse", role: "Wrestler",
      inRing: 70, psychology: 75, charisma: 78, mic: 73, popularity: 66, morale: 75,
      askingPay: 400000
    },
    {
      ringName: "Sébastien Croix", realName: "Sébastien Croix", gimmick: "L'Aristocrate",
      finisher: "Croix de Fer", age: 30, alignment: "Heel", style: "Technicien", role: "Wrestler",
      inRing: 82, psychology: 84, charisma: 79, mic: 82, popularity: 59, morale: 80,
      askingPay: 340000
    },
    {
      ringName: "Jax Donovan", realName: "Jérémy Donovan", gimmick: "Street Fighter",
      finisher: "Donovan DDT", age: 24, alignment: "Face", style: "Brawler", role: "Wrestler",
      inRing: 73, psychology: 68, charisma: 75, mic: 72, popularity: 45, morale: 85,
      askingPay: 180000
    },
    {
      ringName: "Elena Voss", realName: "Éléna Vasseur", gimmick: "The Empress",
      finisher: "Voss Submission", age: 28, alignment: "Heel", style: "Technicien", role: "Wrestler",
      inRing: 85, psychology: 83, charisma: 84, mic: 81, popularity: 67, morale: 85,
      askingPay: 420000
    },
    {
      ringName: "Arthur Pendelton", realName: "Arthur Pendelton", gimmick: "Maître Stratège",
      finisher: "Brainbuster", age: 49, alignment: "Tweener", style: "Technicien", role: "Road Agent",
      inRing: 55, psychology: 95, charisma: 78, mic: 86, popularity: 52, morale: 90,
      askingPay: 260000
    }
  ],
  starterTitles: [
    { name: "PWS World Heavyweight Championship", prestige: 85, holderName: "Damian Vance" },
    { name: "PWS Intercontinental Championship", prestige: 68, holderName: "Kaito Blaze" }
  ],
  starterRivalries: [
    { w1Name: "Alex Mercer", w2Name: "Damian Vance", heat: 65, titleName: "PWS World Heavyweight Championship" }
  ],
  angleTemplates: [
    { id: "promo_faceoff", name: "Face-à-face au micro", heatGain: 10, popGain: 1 },
    { id: "contract_signing", name: "Signature de contrat", heatGain: 12, popGain: 1 },
    { id: "backstage_attack", name: "Attaque / Embuscade", heatGain: 14, popGain: 2 },
    { id: "title_challenge", name: "Défi de championnat", heatGain: 11, popGain: 1 },
    { id: "run_in", name: "Intervention surprise", heatGain: 13, popGain: 2 },
    { id: "press_conf", name: "Conférence de presse", heatGain: 9, popGain: 1 },
    { id: "mind_games", name: "Guerre psychologique", heatGain: 8, popGain: 0 },
    { id: "tribute", name: "Hommage / Célébration", heatGain: 4, popGain: 3 }
  ],
  starterTeams: [
    { name: "The Syndicate", members: ["Damian Vance", "Viktor Korolev"], type: "Tag" }
  ]
};