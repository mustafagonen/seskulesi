/** Kulüp tanımları: [kod, ad, ana renk, ikinci renk]. */
export type ClubDef = readonly [code: string, name: string, c1: string, c2: string];

export const CLUB_DEFS: readonly ClubDef[] = [
  // İngiltere
  ['MUN', 'Manchester United', '#DA291C', '#FBE122'], ['MCI', 'Manchester City', '#6CABDD', '#1C2C5B'],
  ['LIV', 'Liverpool', '#C8102E', '#F6EB61'], ['CHE', 'Chelsea', '#034694', '#DBA111'],
  ['ARS', 'Arsenal', '#EF0107', '#FFFFFF'], ['TOT', 'Tottenham', '#132257', '#FFFFFF'],
  ['EVE', 'Everton', '#003399', '#FFFFFF'], ['NEW', 'Newcastle United', '#241F20', '#FFFFFF'],
  ['WHU', 'West Ham United', '#7A263A', '#1BB1E7'], ['AVL', 'Aston Villa', '#670E36', '#95BFE5'],
  ['LEI', 'Leicester City', '#003090', '#FDBE11'], ['SOU', 'Southampton', '#D71920', '#FFFFFF'],
  // İspanya
  ['RMA', 'Real Madrid', '#FFFFFF', '#FEBE10'], ['BAR', 'Barcelona', '#A50044', '#004D98'],
  ['ATM', 'Atlético Madrid', '#CB3524', '#272E61'], ['SEV', 'Sevilla', '#D71920', '#FFFFFF'],
  ['VAL', 'Valencia', '#FF8C00', '#000000'], ['VIL', 'Villarreal', '#FBE116', '#005187'],
  ['RSO', 'Real Sociedad', '#0067B1', '#FFFFFF'], ['ATH', 'Athletic Bilbao', '#EE2523', '#FFFFFF'],
  ['BET', 'Real Betis', '#00954C', '#FFFFFF'],
  // İtalya
  ['JUV', 'Juventus', '#111111', '#FFFFFF'], ['MIL', 'AC Milan', '#FB090B', '#000000'],
  ['INT', 'Inter', '#0068A8', '#000000'], ['ROM', 'Roma', '#8E1F2F', '#F0BC42'],
  ['NAP', 'Napoli', '#12A0D7', '#FFFFFF'], ['LAZ', 'Lazio', '#87D8F7', '#FFFFFF'],
  ['FIO', 'Fiorentina', '#5B2C83', '#FFFFFF'], ['ATA', 'Atalanta', '#1E71B8', '#000000'],
  ['PAR', 'Parma', '#FFD800', '#003A8F'],
  // Almanya
  ['BAY', 'Bayern Münih', '#DC052D', '#0066B2'], ['BVB', 'Borussia Dortmund', '#FDE100', '#000000'],
  ['LEV', 'Bayer Leverkusen', '#E32221', '#000000'], ['SCH', 'Schalke 04', '#004D9D', '#FFFFFF'],
  ['WOB', 'Wolfsburg', '#65B32E', '#FFFFFF'], ['RBL', 'RB Leipzig', '#DD0741', '#FFFFFF'],
  ['HSV', 'Hamburg', '#005CA9', '#FFFFFF'], ['BRE', 'Werder Bremen', '#1D9053', '#FFFFFF'],
  // Fransa
  ['PSG', 'Paris Saint-Germain', '#004170', '#DA291C'], ['OLY', 'Marsilya', '#2FAEE0', '#FFFFFF'],
  ['OLL', 'Lyon', '#0A4C9F', '#DA291C'], ['MON', 'Monaco', '#E51B22', '#FFFFFF'],
  ['LIL', 'Lille', '#E01E13', '#1D2951'],
  // Türkiye — Süper Lig
  ['GS', 'Galatasaray', '#A90432', '#FDB912'], ['FB', 'Fenerbahçe', '#002D72', '#FFED00'],
  ['BJK', 'Beşiktaş', '#111111', '#FFFFFF'], ['TS', 'Trabzonspor', '#832034', '#00A2E1'],
  ['IBFK', 'Başakşehir', '#F26722', '#1C2B5A'],
  ['SAM', 'Samsunspor', '#E30613', '#FFFFFF'], ['GOZ', 'Göztepe', '#FFED00', '#C8102E'],
  ['KON', 'Konyaspor', '#006633', '#FFFFFF'], ['ANT', 'Antalyaspor', '#E30613', '#FFFFFF'],
  ['ALA', 'Alanyaspor', '#FF6A00', '#006633'], ['KAS', 'Kasımpaşa', '#FFFFFF', '#00205B'],
  ['KAY', 'Kayserispor', '#FFED00', '#E30613'], ['SIV', 'Sivasspor', '#E30613', '#FFFFFF'],
  ['GFK', 'Gaziantep FK', '#E30613', '#111111'], ['RIZ', 'Çaykur Rizespor', '#006633', '#00A0E3'],
  ['ADS', 'Adana Demirspor', '#0047BB', '#FFFFFF'], ['BUR', 'Bursaspor', '#006633', '#FFFFFF'],
  ['GEN', 'Gençlerbirliği', '#E30613', '#111111'], ['ANK', 'Ankaragücü', '#FFED00', '#001A57'],
  ['ESK', 'Eskişehirspor', '#E30613', '#FFED00'], ['EYU', 'Eyüpspor', '#5C2E91', '#F6E500'],
  ['HAT', 'Hatayspor', '#6B1D2A', '#FFFFFF'], ['AKH', 'Akhisarspor', '#006633', '#FFFFFF'],
  ['KAR', 'Karagümrük', '#E30613', '#111111'],
  // Diğer Avrupa
  ['AJX', 'Ajax', '#D2122E', '#FFFFFF'], ['PSV', 'PSV Eindhoven', '#ED1C24', '#FFFFFF'],
  ['BEN', 'Benfica', '#E83030', '#FFFFFF'], ['POR', 'Porto', '#003C7E', '#FFFFFF'],
  ['SPO', 'Sporting CP', '#00814F', '#FFFFFF'], ['CEL', 'Celtic', '#138D4E', '#FFFFFF'],
  ['RAN', 'Rangers', '#1B458F', '#FFFFFF'], ['SHA', 'Shakhtar Donetsk', '#F78F1E', '#000000'],
  // Güney Amerika, ABD, Suudi Arabistan
  ['SAN', 'Santos', '#111111', '#FFFFFF'], ['FLA', 'Flamengo', '#C52613', '#000000'],
  ['BOC', 'Boca Juniors', '#103F91', '#F7B500'], ['RIV', 'River Plate', '#FFFFFF', '#E30613'],
  ['MIA', 'Inter Miami', '#F7B5CD', '#231F20'], ['LAG', 'LA Galaxy', '#00245D', '#FFD200'],
  ['ALN', 'Al-Nassr', '#FFD500', '#1A3C8E'], ['ALH', 'Al-Hilal', '#0B4EA2', '#FFFFFF'],
  ['ALI', 'Al-Ittihad', '#FFD400', '#111111'],
];

/** Süper Lig kulüpleri. Soruların yaklaşık yarısı bu kodlardan birine değer. */
export const SUPER_LIG = new Set([
  'GS', 'FB', 'BJK', 'TS', 'IBFK', 'SAM', 'GOZ', 'KON', 'ANT', 'ALA', 'KAS', 'KAY', 'SIV', 'GFK', 'RIZ',
  'ADS', 'BUR', 'GEN', 'ANK', 'ESK', 'EYU', 'HAT', 'AKH', 'KAR',
]);
