const DEFAULT_DATABASE = {
  meta: {
    name: "PWS Mobile — Univers Complet v1.0",
    author: "iMrBurn",
    description: "Base complète avec fédérations concurrentes, agents libres, diffuseurs TV et types de matchs."
  },
  matchTypes: [
    { id: "1v1", name: "Match Simple (1v1)", prestigeBonus: 0, injuryRisk: 5 },
    { id: "triple", name: "Triple Threat", prestigeBonus: 3, injuryRisk: 8, layout:"triple" },
    { id: "tag", name: "Tag Team (2v2)", prestigeBonus: 2, injuryRisk: 6, layout:"tag" },
    { id: "hardcore", name: "No DQ / Extreme Rules", prestigeBonus: 6, injuryRisk: 18 },
    { id: "cage", name: "Steel Cage Match", prestigeBonus: 8, injuryRisk: 15 },
    { id: "ladder", name: "Ladder Match", prestigeBonus: 10, injuryRisk: 22 },
    { id: "ironman", name: "Iron Man (30 min)", prestigeBonus: 9, injuryRisk: 14 },
    { id: "submission", name: "Match par soumission", prestigeBonus: 3, injuryRisk: 6 },
    { id: "iquit", name: "I Quit Match", prestigeBonus: 5, injuryRisk: 14 },
    { id: "lms", name: "Last Man Standing", prestigeBonus: 6, injuryRisk: 14 },
    { id: "streetfight", name: "Street Fight", prestigeBonus: 5, injuryRisk: 16 },
    { id: "tables", name: "Tables Match", prestigeBonus: 6, injuryRisk: 16 },
    { id: "fcaw", name: "Falls Count Anywhere", prestigeBonus: 5, injuryRisk: 13 },
    { id: "firstblood", name: "First Blood", prestigeBonus: 4, injuryRisk: 12 },
    { id: "strap", name: "Strap Match", prestigeBonus: 5, injuryRisk: 10 },
    { id: "dogcollar", name: "Dog Collar Match", prestigeBonus: 5, injuryRisk: 13 },
    { id: "casket", name: "Casket Match", prestigeBonus: 6, injuryRisk: 10 },
    { id: "barbed", name: "Barbed Wire Match", prestigeBonus: 7, injuryRisk: 20 },
    { id: "tlc", name: "TLC (Tables, Ladders & Chairs)", prestigeBonus: 11, injuryRisk: 26 },
    { id: "hiac", name: "Hell in a Cell", prestigeBonus: 12, injuryRisk: 24 },
    { id: "triple_ladder", name: "Triple Threat Ladder", prestigeBonus: 11, injuryRisk: 24, layout:"triple" },
    { id: "tag_tables", name: "Tag Team Tables", prestigeBonus: 6, injuryRisk: 16, layout:"tag" },
    { id: "tag_ladder", name: "Tag Team Ladder", prestigeBonus: 10, injuryRisk: 22, layout:"tag" },
    { id: "tag_cage", name: "Tag Team Cage", prestigeBonus: 8, injuryRisk: 16, layout:"tag" },
    { id: "tag_tlc", name: "Tag Team TLC", prestigeBonus: 12, injuryRisk: 26, layout:"tag" },
    { id: "tag_hardcore", name: "Tag Team Extreme Rules", prestigeBonus: 6, injuryRisk: 18, layout:"tag" },
    { id: "handicap", name: "Handicap 1 vs 2", prestigeBonus: 1, injuryRisk: 9, layout:"multi", sizes:[1,2] },
    { id: "handicap3", name: "Handicap 1 vs 3", prestigeBonus: 1, injuryRisk: 11, layout:"multi", sizes:[1,3] },
    { id: "six_man", name: "Tag à 6 (3 vs 3)", prestigeBonus: 3, injuryRisk: 8, layout:"multi", sizes:[3,3] },
    { id: "tag3way", name: "Tag à 3 équipes (6 pers.)", prestigeBonus: 5, injuryRisk: 10, layout:"multi", sizes:[2,2,2] },
    { id: "eight_man", name: "Tag à 8 (4 vs 4)", prestigeBonus: 4, injuryRisk: 9, layout:"multi", sizes:[4,4] },
    { id: "survivor", name: "Survivor Series (5 vs 5)", prestigeBonus: 9, injuryRisk: 12, layout:"multi", sizes:[5,5], elim:true },
    { id: "fatal4", name: "Fatal 4-Way", prestigeBonus: 5, injuryRisk: 10, layout:"multi", free:{min:4,max:4,def:4} },
    { id: "five_way", name: "Match à 5", prestigeBonus: 6, injuryRisk: 11, layout:"multi", free:{min:5,max:5,def:5} },
    { id: "six_way", name: "Match à 6", prestigeBonus: 7, injuryRisk: 12, layout:"multi", free:{min:6,max:6,def:6} },
    { id: "elimchamber", name: "Elimination Chamber", prestigeBonus: 12, injuryRisk: 24, layout:"multi", free:{min:6,max:6,def:6}, elim:true },
    { id: "mitb", name: "Money in the Bank (Ladder)", prestigeBonus: 12, injuryRisk: 24, layout:"multi", free:{min:6,max:10,def:8} },
    { id: "gauntlet", name: "Gauntlet Match", prestigeBonus: 8, injuryRisk: 12, layout:"multi", free:{min:4,max:12,def:6}, elim:true },
    { id: "battle_royal", name: "Battle Royal", prestigeBonus: 5, injuryRisk: 10, layout:"multi", free:{min:8,max:20,def:12}, elim:true },
    { id: "royal_rumble", name: "Royal Rumble (30 participants)", prestigeBonus: 15, injuryRisk: 12, layout:"multi", free:{min:10,max:30,def:30}, elim:true, rumble:true }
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