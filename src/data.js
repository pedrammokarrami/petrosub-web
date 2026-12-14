/**
 * Game catalogue for the Game step.
 *
 * Add a game by adding its title to TITLES — the id is generated from the title,
 * so no other file needs to change. The Game step searches this list.
 */
const TITLES = [
  'Alan Wake 2', 'Alan Wake', 'Control', 'Cyberpunk 2077', 'The Witcher 3: Wild Hunt',
  "Baldur's Gate 3", 'Elden Ring', 'Dark Souls III', 'Sekiro: Shadows Die Twice',
  'Bloodborne', "Demon's Souls", 'Armored Core VI', 'Lies of P', 'Nioh 2',
  'The Last of Us Part I', 'The Last of Us Part II', 'God of War', 'God of War Ragnarök',
  'Horizon Zero Dawn', 'Horizon Forbidden West', 'Ghost of Tsushima',
  "Marvel's Spider-Man Remastered", "Marvel's Spider-Man 2", 'Returnal',
  'Ratchet & Clank: Rift Apart', "Uncharted 4: A Thief's End", 'Death Stranding',
  'Days Gone', 'Detroit: Become Human', 'Until Dawn', 'The Quarry',
  'Silent Hill 2', 'Resident Evil 2', 'Resident Evil 3', 'Resident Evil 4',
  'Resident Evil Village', 'Resident Evil 7', 'Dead Space', 'The Callisto Protocol',
  'Alien: Isolation', 'Amnesia: The Bunker', 'Outlast 2', 'Red Dead Redemption 2',
  'Grand Theft Auto V', 'Grand Theft Auto IV', 'Max Payne 3', 'L.A. Noire',
  'Mafia: Definitive Edition', 'Sleeping Dogs', 'Watch Dogs 2', 'Watch Dogs: Legion',
  "Assassin's Creed Origins", "Assassin's Creed Odyssey", "Assassin's Creed Valhalla",
  "Assassin's Creed Mirage", "Assassin's Creed Shadows", 'Far Cry 3', 'Far Cry 4',
  'Far Cry 5', 'Far Cry 6', 'Far Cry Primal', 'Metro Exodus', 'Metro: Last Light',
  'S.T.A.L.K.E.R. 2', 'Fallout 4', 'Fallout 76', 'Starfield',
  'The Elder Scrolls V: Skyrim', 'The Elder Scrolls IV: Oblivion', 'Mass Effect',
  'Dragon Age: Inquisition', 'Dragon Age: The Veilguard', 'Hogwarts Legacy',
  'Star Wars Jedi: Fallen Order', 'Star Wars Jedi: Survivor', 'Star Wars Battlefront II',
  'Diablo IV', 'Diablo II: Resurrected', 'Path of Exile 2', 'Last Epoch', 'Grim Dawn',
  'Monster Hunter: World', 'Monster Hunter Rise', 'Monster Hunter Wilds',
  "Dragon's Dogma 2", 'Final Fantasy VII Remake', 'Final Fantasy XVI',
  'Final Fantasy XIV', 'Final Fantasy XV', 'Persona 5 Royal', 'Persona 3 Reload',
  'Metaphor: ReFantazio', 'Yakuza: Like a Dragon', 'Like a Dragon: Infinite Wealth',
  'Judgment', 'Lost Judgment', 'Kingdom Hearts III', 'NieR: Automata',
  'NieR Replicant', 'Bayonetta 3', 'Devil May Cry 5', 'Metal Gear Solid V',
  'Halo Infinite', 'Halo: The Master Chief Collection', 'Gears 5', 'Forza Horizon 5',
  'Forza Motorsport', 'Microsoft Flight Simulator', 'Sea of Thieves', 'Grounded',
  'Pentiment', 'Hi-Fi Rush', 'Ori and the Will of the Wisps', 'Hollow Knight',
  'Hollow Knight: Silksong', 'Celeste', 'Hades', 'Hades II', 'Dead Cells',
  'Blasphemous 2', 'Cuphead', 'It Takes Two', 'Split Fiction', 'A Way Out',
  'Overcooked! 2', 'Stardew Valley', 'Animal Crossing: New Horizons',
  'The Legend of Zelda: Tears of the Kingdom', 'The Legend of Zelda: Breath of the Wild',
  'Super Mario Odyssey', 'Metroid Dread', 'Metroid Prime Remastered', 'Splatoon 3',
  'Mario Kart 8 Deluxe', 'Pikmin 4', 'Fire Emblem: Three Houses',
  'Xenoblade Chronicles 3', 'Pokémon Scarlet and Violet', 'Pokémon Legends: Arceus',
  'Astro Bot', 'Sackboy: A Big Adventure', 'Ghostwire: Tokyo', 'Deathloop',
  'Dishonored 2', 'Prey', 'Wolfenstein II', 'Doom Eternal', 'Doom', 'Titanfall 2',
  'Apex Legends', 'Overwatch 2', 'Valorant', 'Counter-Strike 2', 'Rainbow Six Siege',
  'Destiny 2', 'Warframe', 'Helldivers 2', 'The Finals', 'Fortnite', 'Minecraft',
  'Roblox', 'Terraria', 'Valheim', 'Palworld', 'Enshrouded', "No Man's Sky",
  'Elite Dangerous', 'EVE Online', 'Cities: Skylines II', 'Civilization VI',
  'Age of Empires IV', 'Total War: Warhammer III', 'Crusader Kings III', 'Stellaris',
  'Anno 1800', 'Frostpunk 2', 'Factorio', 'Satisfactory', 'RimWorld',
  'Dwarf Fortress', 'Oxygen Not Included', 'Slay the Spire', 'Balatro',
  'Vampire Survivors', 'The Binding of Isaac', 'Enter the Gungeon',
  'Risk of Rain 2', 'Deep Rock Galactic', 'Lethal Company', 'Phasmophobia',
  'Content Warning', 'Chained Together', 'Dying Light 2', 'Dead Island 2',
  'Borderlands 3', "Tiny Tina's Wonderlands", 'Remnant 2', 'Lords of the Fallen',
  'Wo Long: Fallen Dynasty', 'Stellar Blade', 'Black Myth: Wukong',
  'Warhammer 40,000: Space Marine 2', 'Warhammer 40,000: Darktide',
  'Warhammer: Vermintide 2', 'Sea of Stars', 'Chained Echoes',
  'Octopath Traveler II', 'Dragon Quest XI S', 'Ni no Kuni II', 'Tales of Arise',
  'Granblue Fantasy: Relink', "Dragon's Crown", 'Unicorn Overlord', '13 Sentinels',
  'Disco Elysium', 'Citizen Sleeper', 'Slay the Princess',
  'The Case of the Golden Idol', 'Return of the Obra Dinn', 'Outer Wilds',
  'Subnautica', 'Subnautica: Below Zero', 'The Forest', 'Sons of the Forest',
  'Green Hell', 'Raft', 'Astroneer', 'Core Keeper', 'V Rising',
  "Don't Starve Together", 'Project Zomboid', '7 Days to Die', 'DayZ', 'Rust',
  'ARK: Survival Ascended'
];

const slug = (title) =>
  title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const GAMES = TITLES.map((title) => ({ id: slug(title), title }));
