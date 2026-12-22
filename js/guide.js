// What the Guide screen shows. Pure data, so it works offline and tests can check it.
const LETTERS = {
  A: ['Alfa', '.-'], B: ['Bravo', '-...'], C: ['Charlie', '-.-.'], D: ['Delta', '-..'], E: ['Echo', '.'], F: ['Foxtrot', '..-.'],
  G: ['Golf', '--.'], H: ['Hotel', '....'], I: ['India', '..'], J: ['Juliett', '.---'], K: ['Kilo', '-.-'], L: ['Lima', '.-..'],
  M: ['Mike', '--'], N: ['November', '-.'], O: ['Oscar', '---'], P: ['Papa', '.--.'], Q: ['Quebec', '--.-'], R: ['Romeo', '.-.'],
  S: ['Sierra', '...'], T: ['Tango', '-'], U: ['Uniform', '..-'], V: ['Victor', '...-'], W: ['Whiskey', '.--'], X: ['X-ray', '-..-'],
  Y: ['Yankee', '-.--'], Z: ['Zulu', '--..'],
  0: ['Zero', '-----'], 1: ['One', '.----'], 2: ['Two', '..---'], 3: ['Three', '...--'], 4: ['Four', '....-'],
  5: ['Five', '.....'], 6: ['Six', '-....'], 7: ['Seven', '--...'], 8: ['Eight', '---..'], 9: ['Nine', '----.'],
  '/': ['Slash', '-..-.'],
};
const dots = (m) => m.replaceAll('.', '·').replaceAll('-', '–');

export function spell(text) {
  const known = [...String(text).toUpperCase()].map((c) => LETTERS[c]).filter(Boolean);
  return { words: known.map((l) => l[0]).join(' '), morse: known.map((l) => dots(l[1])).join('   ') };
}

export const ALPHABET = Object.entries(LETTERS).filter(([c]) => /[A-Z]/.test(c)).concat(Object.entries(LETTERS).filter(([c]) => !/[A-Z]/.test(c)))
  .map(([c, [word, morse]]) => [c, `${word}  ${dots(morse)}`]);

export const Q_CODES = [
  ['QRL', 'This frequency is in use. As a question: is it in use? Ask before you call.'],
  ['QRM', 'Interference from other stations.'],
  ['QRN', 'Static or natural noise.'],
  ['QRO', 'High power, or raise your power.'],
  ['QRP', 'Low power, usually 5 watts or less.'],
  ['QRS', 'Send Morse more slowly.'],
  ['QRT', 'I am shutting down my station.'],
  ['QRV', 'I am ready.'],
  ['QRX', 'Stand by. I will call you again.'],
  ['QRZ', 'Who is calling me?'],
  ['QSB', 'Your signal is fading.'],
  ['QSL', 'I confirm I received it. Also the card or record that confirms a contact.'],
  ['QSO', 'A contact with another station.'],
  ['QSP', 'I will relay your message.'],
  ['QST', 'A message to all hams.'],
  ['QSY', 'Change to another frequency.'],
  ['QTH', 'My location.'],
  ['QTR', 'The exact time.'],
];

export const SIGNALS = [
  ['59', 'Voice: perfectly readable and very strong. The usual good report.'],
  ['599', 'Morse and RTTY: the same, plus a clean tone.'],
  ['-10', 'FT8 and FT4: signal strength in decibels. The software fills it in.'],
  ['R 1–5', 'First number, readability: 1 unreadable, 2 barely, 3 with difficulty, 4 almost no difficulty, 5 perfect.'],
  ['S 1–9', 'Second number, strength: 1 faint, 3 weak, 5 fairly good, 7 moderately strong, 9 very strong.'],
  ['T 1–9', 'Third number, tone, Morse only: 9 is a pure tone.'],
];

export const MORSE_SHORT = [
  ['CQ', 'Calling any station.'], ['DE', 'From, as in W1AW DE K4ABC.'], ['K', 'Go ahead, anyone.'], ['KN', 'Go ahead, only the station I named.'],
  ['BK', 'Back to you, without callsigns.'], ['R', 'Received.'], ['AR', 'End of message.'], ['SK', 'End of contact.'],
  ['73', 'Best regards.'], ['88', 'Love and kisses.'], ['TNX, TU', 'Thanks. Thank you.'], ['PSE', 'Please.'], ['AGN', 'Again.'],
  ['UR', 'Your, or you are.'], ['ES', 'And.'], ['HW', 'How do you copy?'], ['5NN', '599, sent fast.'], ['FB', 'Fine business: great.'],
  ['OM', 'Old man: any male operator.'], ['YL', 'Young lady: any female operator.'], ['WX', 'Weather.'], ['ANT', 'Antenna.'], ['HI HI', 'Laughter.'],
];

export const WORDS = [
  ['CQ', 'A call to anyone listening.'],
  ['DX', 'A distant station, often in another country.'],
  ['Elmer', 'An experienced ham who helps new ones.'],
  ['HT', 'A handheld radio.'],
  ['Simplex', 'Radio to radio on one frequency, with no repeater.'],
  ['Repeater', 'A station that hears you on one frequency and sends you out on another, from a high spot.'],
  ['Offset', 'The gap between a repeater’s two frequencies. Usually 600 kHz on 2 m and 5 MHz on 70 cm.'],
  ['Tone', 'A low tone (CTCSS or PL) many repeaters need before they let you in.'],
  ['Net', 'A scheduled on-air meeting. Net control says when to talk.'],
  ['Pileup', 'Many stations calling one station at once.'],
  ['Split', 'Listening on one frequency and sending on another.'],
  ['Ragchew', 'A long, relaxed chat.'],
  ['POTA', 'Parks on the Air: contacts made from public parks.'],
];

export const CALLING = [
  ['146.520', '2 m FM simplex calling'], ['446.000', '70 cm FM simplex calling'], ['52.525', '6 m FM simplex calling'],
  ['50.125', '6 m SSB calling'], ['144.200', '2 m SSB calling'], ['432.100', '70 cm SSB calling'],
  ['28.400', '10 m SSB, where many Technicians meet'],
  ['3.573', '80 m FT8'], ['7.074', '40 m FT8'], ['10.136', '30 m FT8'], ['14.074', '20 m FT8'], ['18.100', '17 m FT8'],
  ['21.074', '15 m FT8'], ['24.915', '12 m FT8'], ['28.074', '10 m FT8'], ['50.313', '6 m FT8'], ['144.174', '2 m FT8'],
];

// US limits in ITU Region 2, from 47 CFR 97.301, 97.305 and 97.307, read 22 Dec 2026.
// [band, Morse and digital, voice]; a string is a note instead of a range. 60 m has its own rules, in the notes.
const CW = 'Morse only';
const upper = [['30m', [10.1, 10.15], 'No voice'], ['17m', [18.068, 18.11], [18.11, 18.168]], ['12m', [24.89, 24.93], [24.93, 24.99]], ['10m', [28, 28.3], [28.3, 29.7]]];
const vhf = [['6m', [50, 54], [50.1, 54]], ['2m', [144, 148], [144.1, 148]], ['1.25m', [222, 225], [222, 225]], ['70cm', [420, 450], [420, 450]]];
const byBand = (rows) => rows.sort((a, b) => a[1][0] - b[1][0]);
export const PRIVILEGES = {
  Technician: byBand([['80m', [3.525, 3.6], CW], ['40m', [7.025, 7.125], CW], ['15m', [21.025, 21.2], CW], ['10m', [28, 28.3], [28.3, 28.5]], ...vhf]),
  General: byBand([['160m', [1.8, 2], [1.8, 2]], ['80m', [3.525, 3.6], [3.8, 4]], ['40m', [7.025, 7.125], [7.175, 7.3]],
    ['20m', [14.025, 14.15], [14.225, 14.35]], ['15m', [21.025, 21.2], [21.275, 21.45]], ...upper, ...vhf]),
  Extra: byBand([['160m', [1.8, 2], [1.8, 2]], ['80m', [3.5, 3.6], [3.6, 4]], ['40m', [7, 7.125], [7.125, 7.3]],
    ['20m', [14, 14.15], [14.15, 14.35]], ['15m', [21, 21.2], [21.2, 21.45]], ...upper, ...vhf]),
};
const HIGHER = '60 m: 5.3515–5.3665 MHz at up to 9.15 watts ERP, and the channels 5.332, 5.348, 5.373 and 5.405 MHz at up to 100 watts ERP. Power is at most 200 watts on 30 m and 1,500 watts elsewhere.';
export const PRIVILEGE_NOTES = {
  Technician: 'Voice on 10 m is SSB only. Power is at most 200 watts on 80, 40, 15 and 10 m, and 1,500 watts on the VHF and UHF bands shown.',
  General: HIGHER, Extra: HIGHER,
};
