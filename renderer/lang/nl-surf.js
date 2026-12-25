// Dutch for this part of Orbyt. Keys are the English text exactly as it appears in one text node or attribute (trimmed).
// Patterns: [hint, regex, replacement]; see lang-nl.js for examples.
ORBYT_NL_ADD({ exact: {
  "Channels": "Zenders", "Earlier and later": "Eerder en later", "Remind or record": "Herinneren of opnemen", "Do it": "Uitvoeren", "Choose": "Kiezen", "Close": "Sluiten",
  "Keep watching": "Verder kijken", "Has been on": "Is geweest", "Coming up": "Straks",
  "Cancel recording": "Opname annuleren",
  "No guide for this channel": "Geen gids voor deze zender",
  "The guide did not answer for this channel.": "De gids gaf geen antwoord voor deze zender.",
  "That did not work.": "Dat is niet gelukt.",
  "This programme did not open. Your provider may not have it any more.": "Dit programma ging niet open. Misschien heeft je aanbieder het niet meer.",
  "Orbyt will remind you a minute before it starts.": "Orbyt herinnert je een minuut voordat het begint.",
  "Recording cancelled.": "Opname geannuleerd.",
  "This will be recorded. Keep Orbyt open (it can be minimised).": "Dit wordt opgenomen. Laat Orbyt openstaan (minimaliseren mag).",
  "Planned, but it overlaps with another recording and your account cannot play that many at once.": "Gepland, maar het overlapt met een andere opname en je account kan er niet zoveel tegelijk afspelen.",
  "Browse channels over the picture": "Door zenders bladeren over het beeld", "See what is on the other channels while this one plays": "Zie wat er op de andere zenders is terwijl deze doorspeelt",
  "Start a channel first": "Zet eerst een zender aan",
  "Switching channels": "Wisselen van zender",
  "Arrow keys browse before they switch": "Pijltjes bladeren eerst, dan pas wisselen",
  "Up and down show what is on the other channels first; Enter goes there. When this is off they switch at once.": "Omhoog en omlaag laten eerst zien wat er op de andere zenders is; met Enter ga je erheen. Staat dit uit, dan wisselen ze meteen.",
  "Show the channel banner when switching": "Zenderinfo tonen bij het wisselen",
  "The name of the channel, what is on now and what comes next, for a few seconds.": "Een paar seconden de naam van de zender, wat er nu is en wat er straks komt.",
  "Switched on": "Staat aan", "Switched off": "Staat uit",
}, patterns: [
  [" left", /^(\d+) h(?: (\d+) min)? left$/, (m, h, min) => h + ' u' + (min ? ' ' + min + ' min' : '') + ' over'],
] });
