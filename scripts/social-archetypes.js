/**
 * tsl-social-conflict | social-archetypes.js
 *
 * v3 data (design: docs/v3-design.md):
 *   APPROACHES  — how the speaker comes at someone: Pressure · Heart · Reason.
 *   SOCIAL_TRIADS — how a nature copes with people (Karen Horney): against
 *                 them, toward them, away from them. Three groups of natures;
 *                 the approaches keep their own names (until 3.26 both said
 *                 Power · Emotion · Order, and a Martyr "of Emotion" was the
 *                 one Heart works worst on).
 *   SOCIAL_ARCHETYPES — the nine hidden natures. On each one approach works
 *                 best (`key`: advantage), one works worst (`wall`:
 *                 disadvantage); the third is a normal roll. On screen it says
 *                 just that — "key" and "wall" are ids (the user, 2026-12-27:
 *                 «я не розумію що таке ключ»). Each names its PRICE when it says "yes, but",
 *                 pushes back its own way on a "no", and either ends the talk
 *                 or keeps listening after refusing something big. Inside a
 *                 triad all three key/wall pairs differ, so knowing the triad
 *                 is never enough — you read the person.
 *   PROFILE_POINTS — the dossier (Desire and Fear are levers).
 *   BOND_TYPES  — relationships; a bond's approach gets +● against that person.
 *   SocialArchetypeManager — reads/writes all of it on actor flags.
 */

console.log("TSL | Loading social-archetypes.js...");

const SOCIAL_FENCING_SCOPE = "tsl-social-conflict";

/**
 * The three APPROACHES. Every maneuver but the Read comes at a person one of
 * these ways. `school` — the bond school that feeds it (+● for a bond of
 * that kind). `cost` — what this way costs (talk.js applies it). `who` — the
 * character who leans this way (their archetype).
 */
const APPROACHES = {
  pressure: {
    id: "pressure", label: "Pressure", icon: "fa-hand-fist", color: "#e8557a", school: "power",
    gist: "Come at them hard.",
    short: "threats, a challenge, shame",
    examples: "a challenge, a threat, shame, coldness, provocation, shaking their certainty, a higher law",
    cost: "A “yes” has no price, but they take a String on you: they'll remember who made them.",
    who: "you take what you want: you push, you dare, you don't back down",
    skills: ["itm", "dec", "prf", "per", "ath"],
  },
  heart: {
    id: "heart", label: "Heart", icon: "fa-heart", color: "#9b6ee8", school: "attention",
    gist: "Go through what they feel.",
    short: "praise, pity, guilt",
    examples: "admiration, charm, pity, guilt, jealousy, your own vulnerability",
    cost: "A “yes” comes at their price. After any miss they take a String on you: now they know how you feel.",
    who: "you feel people, and you know how to reach them",
    skills: ["per", "prf", "ins", "dec"],
  },
  reason: {
    id: "reason", label: "Reason", icon: "fa-scale-balanced", color: "#55b8e8", school: "order",
    gist: "Go through facts and interest.",
    short: "an argument, proof, an offer",
    examples: "an argument, proof, an offer, one precise question, a puzzle",
    cost: "A “yes” comes at their price. A plain miss costs nothing.",
    who: "you keep a cool head, and always have something to offer",
    skills: ["per", "inv", "ins", "his", "dec"],
  },
};
const APPROACH_ORDER = ["pressure", "heart", "reason"];

/**
 * The three TRIADS — how a nature copes with people (Horney's three
 * directions). Ids are kept from earlier versions (saved data).
 */
const SOCIAL_TRIADS = {
  power: {
    id: "power", label: "Against people", color: "#e8557a",
    gist: "they push, compete, hold power",
  },
  attention: {
    id: "attention", label: "Toward people", color: "#9b6ee8",
    gist: "they need to be seen, loved, needed",
  },
  order: {
    id: "order", label: "Away from people", color: "#55b8e8",
    gist: "they trust rules, knowledge and ledgers more than anyone",
  },
};

/**
 * The nine natures. `key` — the approach that works best on them, `wall` — the
 * one that works worst; `keyText` / `wallText` say how that looks in a scene,
 * `why` — in one line, why these two. `price` — what they want in return when they
 * say "yes, but" (`string: true` = paying it hands them a String on you).
 * `press` — how they hit back when you miss; `hurts` — the emotion that
 * leaves on whoever missed against them. `audience` — what witnesses
 * do to an ask (+2 it goes easier, −2 harder, 0 nothing; `audienceWhy` says
 * why) — hidden, like the key and the wall. `psych` grounds the type in real
 * psychology. `craves` / `dreads` / `never` — what such a person wants, fears and won't do when
 * the GM wrote nothing of their own in the dossier.
 * (Whether they'll hear you again after a refusal is the GM's call — the
 * "after a no" stance of before 3.18 is gone: the user, 2026-11-14.)
 */
const SOCIAL_ARCHETYPES = [
  // ── Against people ──────────────────────────────────────────────────
  {
    id: "tyrant",
    label: "Tyrant",
    triad: "power",
    key: "heart",
    keyText: "Praise them, and ask as a favour — never demand. They'll agree, so as to go on looking great.",
    wall: "pressure",
    wallText: "A threat or a challenge. They answer force with force, and won't give way for anything.",
    price: { text: "Ask it as a favour — on your knee, in front of their people.", string: false },
    press: "They give an order in front of everyone: obey, or be shamed.",
    hurts: "frightened",
    audience: -2,
    audienceWhy: "they never give way in front of their own people",
    why: "Lives on admiration. Meets force with force.",
    description: "Has to be in charge. Resists force, and gives way only to praise.",
    hint: "Flatter them, and ask as a favour. Never threaten them.",
    psych: "A narcissist who hungers for power. Behind the need to control everyone hides a fear of being small. Studies show that praise works on powerful people even when they suspect it.",
    craves: "For everyone to obey them, and for it to show",
    dreads: "Looking weak in front of others",
    never: "Won't apologise or give way in front of people",
    tells: ["Orders everyone about, and interrupts them", "Punishes those who argue, and rewards the loyal", "Never admits to a mistake in public"],
  },
  {
    id: "machiavellian",
    label: "Schemer",   // id stays "machiavellian" (saved data)
    triad: "power",
    key: "heart",
    keyText: "Show weakness: admit a mistake, give way on something small. They'll decide they're winning, and say too much.",
    wall: "reason",
    wallText: "Evidence and questioning. They stay calm, wriggle out, and learn more about you than you do about them.",
    price: { text: "You'll owe them a favour. Which one, they'll say later.", string: true },
    press: "They offer help that has to be paid for later.",
    hurts: "insecure",
    audience: -2,
    audienceWhy: "they make deals only behind closed doors",
    why: "Grabs at any weakness you show. In an argument, always a step ahead.",
    description: "Manipulates people on the quiet: patient, cynical, always a few moves ahead.",
    hint: "Show weakness, and let them think they're winning. Don't question them or argue.",
    psych: "Machiavellianism, one of the traits of the “Dark Triad”: cold calculation, and no faith in people. Such people hardly feel guilt, and stay calm and convincing under any number of questions.",
    craves: "To have something on everyone, and let no one know",
    dreads: "That somebody will outsmart them",
    never: "Won't tell anyone all they know",
    tells: ["Answers your questions with questions of their own", "Does nothing for free: a favour for a favour", "Watches who comes in and who goes out"],
  },
  {
    id: "duelist",
    label: "Duelist",
    triad: "power",
    key: "pressure",
    keyText: "Challenge them, best of all in front of others. Their honour won't let them refuse.",
    wall: "heart",
    wallText: "Pleading and complaining. They don't pity weakness, they despise it.",
    price: { text: "First beat them at something, in front of others.", string: false },
    press: "They make a challenge in front of everyone: accept, or admit that they're better.",
    hurts: "angry",
    audience: 2,
    audienceWhy: "in front of people they can't turn a challenge down",
    why: "Can't refuse a challenge. Despises pity.",
    description: "Proud, and can't refuse a fair challenge. Despises dirty tricks.",
    hint: "Challenge them, best of all in front of others. Don't beg, and don't play weak.",
    psych: "Wilhelm Reich described such a character: proud, always competing, in need of an audience — and vengeful when shamed. Cultures of honour live by the same rule: what people think of you is what matters most.",
    craves: "To meet a worthy opponent, and win with everyone watching",
    dreads: "That people will think them not worth fighting",
    never: "Won't strike from behind, or turn down a fair challenge",
    tells: ["Takes every dare personally", "Remembers every insult and every victory", "Loves an audience, and despises tricks"],
  },

  // ── Toward people ─────────────────────────────────────────────────
  {
    id: "martyr",
    label: "Martyr",
    triad: "attention",
    key: "pressure",
    keyText: "Say straight out what has to be done: no thanks, no pity. They'll do it, because they're the one who always does everything. But no threats: then you're the villain.",
    wall: "heart",
    wallText: "Sympathy, and offers to help. They refuse, and suffer even louder.",
    price: { text: "Say aloud how hard this is for them. They'll remind you of it later.", string: true },
    press: "“After everything I've done for you…” — and now it's awkward to ask for anything.",
    hurts: "guilty",
    audience: 2,
    audienceWhy: "they want people to see their sacrifice",
    why: "Will do what has to be done: “who, if not me?” Sympathy only makes them suffer louder.",
    description: "Suffers so that everyone can see, and pushes sympathy away.",
    hint: "Say straight out what has to be done. Don't pity them, and don't offer help.",
    psych: "Irvin Yalom called such people “help-rejecting complainers”. Suffering is how they keep others close: it matters more to them to be seen suffering than to be helped.",
    craves: "For everyone to see how they suffer",
    dreads: "That nobody will notice their sacrifice",
    never: "Won't let anyone take the work off their hands",
    tells: ["Tells you, unasked, what they've given up for others", "Refuses help, and is hurt when nobody offers it", "Sighs so that everyone can hear"],
  },
  {
    id: "exalted",
    label: "Idol",   // id stays "exalted" (saved data)
    triad: "attention",
    key: "heart",
    keyText: "Admire them, openly and warmly. They can't resist that.",
    wall: "pressure",
    wallText: "Criticism, or a joke about them. They take it as an attack, and explode.",
    price: { text: "Say in front of everyone that it was all their doing.", string: false },
    press: "They draw everyone's attention to themselves, and nobody hears the request any more.",
    hurts: "insecure",
    audience: 2,
    audienceWhy: "they like to look generous in front of people",
    why: "Can't resist admiration. Takes criticism as a slap in the face.",
    description: "Lives on other people's admiration, and can't stand criticism.",
    hint: "Admire them, openly and warmly. Don't criticise them or joke about them.",
    psych: "Narcissism on show: such people need admiration as others need air. They hear criticism not as advice but as an attack, and answer it with rage.",
    craves: "For everyone to admire them",
    dreads: "That somebody will outshine them",
    never: "Won't share the glory with anyone",
    tells: ["Collects admirers and titles", "Brings up old triumphs at every chance", "Takes criticism as betrayal"],
  },
  {
    id: "caretaker",
    label: "Caretaker",
    triad: "attention",
    key: "heart",
    keyText: "Tell them how bad things are, and that it's their help you need. They'll rush to save you.",
    wall: "reason",
    wallText: "An offer to pay, or to trade. They help, they don't sell, so they'll take offence.",
    price: { text: "Let them do more than you asked, and be in their debt.", string: true },
    press: "They start helping though nobody asked — and now they're owed something.",
    hurts: "guilty",
    audience: 0,
    audienceWhy: "they help just the same, whoever is watching",
    why: "Lives to look after others. Takes payment as an insult.",
    description: "Needs to be needed. Takes payment for help as an insult.",
    hint: "Tell them how bad things are, and ask for help. Don't offer to pay.",
    psych: "John Bowlby called it “compulsive caregiving”: such people feel worth something only while somebody needs them. They feel guilty for other people's pain.",
    craves: "To be needed by somebody",
    dreads: "Being left with a debt they can't repay",
    never: "Won't turn away anyone in need",
    tells: ["Feeds, mends and fixes before anyone asks", "Apologises for what others have done", "Can't watch someone struggle and not help"],
  },

  // ── Away from people ────────────────────────────────────────────────
  {
    id: "dogmatic",
    label: "Zealot",   // id stays "dogmatic" (saved data)
    triad: "order",
    key: "pressure",
    keyText: "Make them doubt that they're right, then appeal to a higher law. They'll grab hold of it.",
    wall: "reason",
    wallText: "An argument. They know the rules better than you do, and they'll win it. A bribe will only offend them.",
    price: { text: "Swear that you'll keep the rule, too. They won't forget it.", string: true },
    press: "They quote the law, and call whoever is asking a lawbreaker.",
    hurts: "angry",
    audience: -2,
    audienceWhy: "in front of people they can't go against the rule",
    why: "Fears doubt, and obeys a higher law. Won't lose an argument.",
    description: "Trusts rules more than people. Fears doubt more than anything.",
    hint: "Make them doubt, then appeal to a higher law. Don't argue, and don't offer a bribe.",
    psych: "An obsessive character: rules and rituals keep the anxiety down. Nothing torments such people like doubt, and nothing calms them like a higher rule they can obey.",
    craves: "For everything to be done by the rules",
    dreads: "Doubt: what if they're wrong",
    never: "Won't break a rule even once, even to do good",
    tells: ["Quotes rules and holy books", "Makes no exceptions for anyone", "Does everything by the rite, even when it makes no sense"],
  },
  {
    id: "hermit",
    label: "Hermit",
    triad: "order",
    key: "reason",
    keyText: "Give them a puzzle, or ask one precise question. Knowledge interests them more than anything.",
    wall: "pressure",
    wallText: "Shouting, threats, a scene in front of people. They'll simply shut the door.",
    price: { text: "Tell them something true about yourself that few people know.", string: false },
    press: "They say nothing — and then ask one question, about what hurts most.",
    hurts: "hopeless",
    audience: -2,
    audienceWhy: "in front of people they shut themselves off",
    why: "Values knowledge and a precise question. Shuts the door on shouting.",
    description: "Keeps away from people, and opens up only for the sake of knowledge.",
    hint: "Give them a puzzle, or ask a precise question. Don't shout, and don't hurry them.",
    psych: "Nancy McWilliams describes such people as schizoid: they keep their distance, notice everything, and live in their own inner world. What they fear most is that somebody will see right through them.",
    craves: "To know everything about others, and tell nothing about themselves",
    dreads: "That somebody knows too much about them",
    never: "Won't speak of themselves in front of others",
    tells: ["Speaks little, observes everything", "Doesn't answer foolish questions", "Hides their papers and books from everyone"],
  },
  {
    id: "broker",
    label: "Broker",
    triad: "order",
    key: "reason",
    keyText: "Show them what they'll gain. If it pays, they'll agree.",
    wall: "heart",
    wallText: "Asking as a friend, tears, feelings. You can't pay them with that.",
    price: { text: "Pay with something truly valuable, right now.", string: false },
    press: "They name a price of their own, or bring up an old debt.",
    hurts: "hopeless",
    audience: -2,
    audienceWhy: "they never haggle in front of witnesses",
    why: "Reckons the profit. Feelings don't count.",
    description: "Sees a deal in everything, and reckons what's in it for them.",
    hint: "Offer them something that pays. Don't count on their sympathy.",
    psych: "Erich Fromm called it the “marketing orientation”: people, favours and loyalty are goods like any other. One rule such people understand best: you give me something, I give you something.",
    craves: "To come out of every deal with a profit",
    dreads: "A debt that's never paid back",
    never: "Won't give anything for nothing",
    tells: ["Turns every talk into haggling", "Knows the price of everything, even of a present", "Writes down who owes them, and how much"],
  },
];

/**
 * ARCHETYPE_REACTIONS — what it looks like when your words land the way that
 * works best on them: a line on the card of an ask, a Seduce or a lie that
 * worked. 20 per type, all VEILED: they never name the nature. Until 3.27 these
 * were the wounds of v1–v2 («knuckles whiten» — at praise); each line now fits
 * the approach that lands: praise, a weakness shown, a challenge, "who if not
 * you", a doubt, a good question, a good offer.
 */
const ARCHETYPE_REACTIONS = {
  tyrant: [
    "They straighten up, pleased: that's how one ought to speak to them.",
    "Their voice softens: now they can afford to be kind.",
    "They look around: did everyone hear what you said?",
    "They wave a hand, as if granting you a favour.",
    "A short nod — the kind they keep for their own people.",
    "They lean back in the chair and let you go on.",
    "The corners of their mouth twitch: they like that.",
    "They were about to have you shown out. They change their mind.",
    "They quietly repeat your last words.",
    "“Go on,” they say, and for once it isn't an order.",
    "They send the guard a step away from you.",
    "They let you sit down. They've let nobody else.",
    "They ask you to say it again, louder.",
    "Their shoulders come down: nobody here is challenging them.",
    "They look at you for the first time as at someone they need.",
    "They interrupt you — but only to agree.",
    "They take it as their due, yet you can see they're pleased.",
    "They turn to their people: you see, that's how one asks.",
    "They keep silent for a moment, so that everyone remembers your words.",
    "For a moment they don't look stern at all — they look grateful.",
  ],
  machiavellian: [
    "Their eyes light up: you're showing them something they can use.",
    "They nod with sympathy and remember every word.",
    "They pour you a drink and ask you to tell them more.",
    "They agree a little too quickly.",
    "They lean closer: now they're interested.",
    "“Of course I'll help,” they say, already working out what to ask for later.",
    "They lower their voice, as if you were on the same side now.",
    "They touch your sleeve — warmly, and at just the right moment.",
    "They stop glancing at the door: this is worth staying for.",
    "They smile as if you'd just handed them something valuable.",
    "They ask one question about your trouble — exactly the right one.",
    "They give in so easily that it puts you on your guard.",
    "They call you by name for the first time.",
    "They put their papers aside: your story is more interesting.",
    "They promise not to tell anyone, though you never asked.",
    "They say it costs them nothing — and watch how grateful you are.",
    "You can see an idea come to them, and they like it.",
    "They say they understand you, and they're very convincing.",
    "They write your name down, just in case.",
    "They agree, looking as if they're the one who won.",
  ],
  duelist: [
    "Their chin goes up: now it's a contest.",
    "They grin: at last, someone who isn't afraid of them.",
    "They take a step forward, not back.",
    "“Is that a challenge?” they ask, and they sound glad.",
    "They put the cup down. You have all their attention.",
    "A short, loud laugh — and they agree without thinking.",
    "Their hand goes to the hilt by itself.",
    "They look round: are there enough people watching?",
    "They flush — with excitement, not with shame.",
    "They can't refuse any more, and it seems they don't want to.",
    "They bow to you, as one does before a fight.",
    "They roll up their sleeves.",
    "“You'll see,” they say, already on their way.",
    "They slowly repeat your words — and nod.",
    "The boredom leaves their face at once.",
    "They set themselves a harder condition than you did.",
    "They hold out a hand: shake on it, quickly.",
    "They look at you with respect for the first time.",
    "They talk faster and louder: they're enjoying this.",
    "They'll sooner do it than have you think they're afraid.",
  ],
  martyr: [
    "A heavy sigh: of course, it has to be them again.",
    "They nod, as if they'd long been waiting for this burden.",
    "“Who, if not me,” they say, and don't wait for an answer.",
    "They stand up straighter — tired and proud at once.",
    "They say it's nothing — in a voice that says it's a great deal.",
    "They put off their own affairs and sigh over them.",
    "They seem almost glad that it's going to be hard.",
    "They ask you not to thank them — and wait a little.",
    "They close their eyes for a moment and agree.",
    "They remind you that nobody else ever offers.",
    "They take it on without asking for how long.",
    "They rub a sore shoulder and say they'll manage.",
    "“Don't worry about me,” they say. Twice.",
    "They were about to leave. Now they stay.",
    "Their voice shakes, but they don't hesitate.",
    "They promise — and add what it will cost them.",
    "They agree so meekly that you feel awkward.",
    "They've already agreed. Now they're telling you how hard it will be.",
    "They glance at the others: has anyone noticed who's doing this?",
    "They cheer up a little: again nobody can manage without them.",
  ],
  exalted: [
    "They turn to you with their whole body, as if to the sun.",
    "“Really?” they ask, though they heard you perfectly well.",
    "They fix their hair: someone is looking at last.",
    "They wave the compliment away — and wait for the next one.",
    "They laugh so brightly that the next table turns round.",
    "Their face lights up, and they forget they meant to refuse.",
    "They ask you to repeat that to the others.",
    "They take you by the arm: now you belong to their circle.",
    "They start telling you a story about themselves.",
    "“Oh, stop it,” they say, and clearly want more.",
    "They're suddenly generous: nothing is too good for someone who understands them.",
    "They look into your eyes a little longer than is polite.",
    "They repeat your words, and make them sound even better.",
    "They hold out a hand to be kissed — half in jest.",
    "They move to where the light is better, and go on listening.",
    "They promise, and loudly, so that everyone hears.",
    "They blush, and they're pleased that you can see it.",
    "They no longer look at anyone else.",
    "They give you some trifle of theirs, to remember them by.",
    "They say you have excellent taste.",
  ],
  caretaker: [
    "Their face softens at once: someone needs them.",
    "They're already looking for a blanket.",
    "“And you kept quiet about that?” they say, getting up.",
    "They take your hands in theirs.",
    "They forget what they were doing.",
    "They ask when you last had a hot meal.",
    "They agree before you've finished speaking.",
    "Their eyes are wet, and they don't hide it.",
    "They're already counting on their fingers what will be needed.",
    "They pull up a chair and sit down beside you.",
    "Now they say “we”, not “you”.",
    "They offer more than you ask for.",
    "They send someone to put the kettle on.",
    "They ask who else needs help.",
    "They ask you not to thank them, and they mean it.",
    "They're worried now — for you, not for themselves.",
    "They put off their own business without a word.",
    "They promise to come themselves, to be sure.",
    "They breathe out: now they know how to help.",
    "They can't say no to that, and don't even try.",
  ],
  dogmatic: [
    "They fall silent: their own rule says the same.",
    "They look for an objection and don't find one.",
    "They open the book, find the page and close it again.",
    "They lower their eyes: there's someone above them, too.",
    "They whisper a line of a prayer, as if asking for advice.",
    "“The law is the law,” they say — this time against themselves.",
    "For a moment the certainty leaves their voice.",
    "They bow their head and do what is proper.",
    "Their hand goes to the sacred sign on their chest.",
    "They ask you not to say that aloud again.",
    "You can hear it: they're afraid you're right.",
    "They agree drily, as one accepts a penance.",
    "They look up, and only then at you.",
    "They ask for a witness: everything must be done properly.",
    "They take their refusal back, word for word as the rule requires.",
    "They stop arguing and ask how to put it right.",
    "The hand that was pointing at the door comes down.",
    "They turn pale: nobody has asked them that in years.",
    "They say they'll have to answer for this — and not to you.",
    "They yield to the rule, not to you. But they yield.",
  ],
  hermit: [
    "They look up from the page: that's a good question.",
    "They open the door a little wider.",
    "For the first time they answer in whole sentences.",
    "They go to the shelf and come back with the right book.",
    "They come closer without noticing it.",
    "They start drawing something to explain it to you.",
    "They correct one word of yours and agree with the rest.",
    "They're silent for a long time — because they're thinking.",
    "“How do you know that?” they ask, and they really want to know.",
    "They clear the papers off the second chair.",
    "They talk faster: it's been long since they could discuss this with anyone.",
    "They nod — once, but it means yes.",
    "They ask you something back. That's rare for them.",
    "They forget that they were going to see you out.",
    "They light a second candle.",
    "Something like a smile — and it's gone.",
    "They check your reasoning and find no mistake.",
    "“That's logical,” they say. From them it's praise.",
    "They let you finish and don't interrupt once.",
    "They'd rather be alone, but this is more interesting.",
  ],
  broker: [
    "They count on their fingers and nod.",
    "“Now we're talking,” they say.",
    "They close the door: this deserves quiet.",
    "They hold out a hand to shake on it.",
    "They write the figure down and underline it twice.",
    "The polite smile turns into a real one.",
    "They already ask “when”, not “whether”.",
    "They try to get a little more out of you — out of habit.",
    "They work it out in their head and see a profit.",
    "They push the scales aside: there's nothing to weigh here.",
    "They say it's a pleasure to do business with you.",
    "They offer you a discount on something else, too.",
    "Their eyes narrow: this is more than they'd hoped for.",
    "They take back the price they named a minute ago.",
    "They pour two cups: a deal ought to be drunk to.",
    "They don't ask why you need it. The sums add up, and that's enough.",
    "They take out the good paper, the one for contracts.",
    "They repeat your terms word for word and change nothing.",
    "They glance at the clock: it doesn't pay to delay now.",
    "They agree so fast that you wonder if you offered too much.",
  ],
};

/**
 * ARCHETYPE_TELLS — observations that POINT at a nature without naming it
 * (what a successful Read notices; the party keeps them). 40 per type, all
 * veiled — something you can see or hear, said plainly: a sign has to help the
 * players guess, so no riddles about the sign itself (the user, 2026-12-28:
 * «не все інтуїтивно звучить»).
 */
const ARCHETYPE_TELLS = {
  tyrant: [
    "They tell people where to stand, and don't notice it themselves.",
    "They decide when a conversation is over. Nobody else does.",
    "They cannot bear an order questioned, even a small one.",
    "Their eyes go first to who holds the power in any room.",
    "They mistake obedience for love, and expect both.",
    "Praise calms them at once. Disobedience they remember.",
    "They test small commands to see who jumps.",
    "They're most at ease when everyone is waiting for them.",
    "They sit on any chair as if it were a throne.",
    "They dread, above all, being made small in front of others.",
    "Once they've given you something, they expect you to obey.",
    "They keep score of slights, and never forgive a public one.",
    "Weakness draws either their protection or their contempt — never nothing.",
    "They speak of loyalty as something everyone owes them.",
    "Question their authority, and their eyes go cold.",
    "They'd rather be feared and needed than liked and ignored.",
    "Flattery works on them even when they know it's flattery.",
    "Control slipping is the one thing that visibly frightens them.",
    "They like to mention how many people serve them.",
    "Most of all they fear the day when nobody obeys them.",
    "They enter a room as if it had been waiting for them.",
    "Titles matter to them: theirs, yours, and whose is higher.",
    "When they advise you, it's really an order.",
    "When something goes wrong, it's always someone below them who's to blame.",
    "They interrupt people and never apologise for it.",
    "They let you feel that being patient with you is a favour.",
    "They remember who bowed and who merely nodded.",
    "They take disagreement as an attack.",
    "They always stand where they can see everyone.",
    "They'd rather hear “as you command” than “thank you”.",
    "A refusal doesn't anger them at first — it astonishes them.",
    "They speak of \"my people\" and mean it possessively.",
    "They decide fast, and treat second-guessing as weakness.",
    "They do people good as if they were pardoning them.",
    "They watch how you treat the powerless, and judge accordingly.",
    "They keep people waiting, so that everyone remembers who's in charge.",
    "They begin to speak only when everyone has fallen silent.",
    "They test loyalty with small, pointless demands.",
    "They trust those who obey them more than those who love them.",
    "Cross them once and you become a problem to be managed, not a person.",
  ],
  machiavellian: [
    "When they're kind to you, they want something from you.",
    "They lie easily, without a moment's pause.",
    "They don't seem to know what shame is.",
    "They watch you the way a player watches a board.",
    "Their sincerity arrives precisely when it's useful.",
    "Insult them, and they shrug. Touch their plans, and they go still.",
    "They're working out what use each person here could be. You too.",
    "Threats bore them; they've already planned around worse.",
    "They remember every secret they hear, and never say they heard it.",
    "They help you gladly, as long as you may come in useful.",
    "They fear only being outmaneuvered, and hide even that.",
    "They don't hold a grudge: it isn't useful.",
    "They've changed sides more than once, and tell it as a joke.",
    "What they say and what they do are never quite the same.",
    "They admire someone's skill — and at once find a use for it.",
    "They see everything you feel. What they feel, you can't tell.",
    "If they betray you, they'll expect you to understand.",
    "After a talk with them you realise they told you nothing about themselves.",
    "They use other people's guilt and honour. Their own, they never mention.",
    "They're sure everybody is playing — so why not win?",
    "Their compliments are always specific — they've been paying attention for a reason.",
    "They ask questions they already know the answers to.",
    "They take on your way of speaking, so that you feel at ease with them.",
    "You get an idea — and then remember that they hinted at it an hour ago.",
    "They keep a rival close and pleasant, the better to read them.",
    "With every person they're someone else.",
    "They never seem to want anything, which is when they want the most.",
    "They remember the detail you forgot you told them.",
    "They can be silent so long that you begin to talk.",
    "They let others have the glory, and keep the decisions for themselves.",
    "They forgive publicly and adjust privately.",
    "If they get angry, it's because they've decided to.",
    "They tell you a small lie to see whether you'll notice.",
    "They befriend the overlooked — servants, clerks, the ones who see everything.",
    "They lose small deliberately to win large later.",
    "You thank them, and they look as if you'd just signed something.",
    "They tell two people opposite things, and don't blink.",
    "They never threaten. Things simply happen to those in their way.",
    "They're very easy to confide in, and that puts you on your guard.",
    "They can wait for months and never show that they're waiting.",
  ],
  duelist: [
    "They can't let a challenge lie, even a foolish one.",
    "Mention their honour, and they're on their feet.",
    "They'd rather lose a glorious fight than win a quiet one.",
    "Every room is measured for who might be worth beating.",
    "Praise of a rival makes them stand taller, jaw set.",
    "They keep their word to the point of ruin, because the word is everything.",
    "A slight to their skill wounds deeper than a slight to their person.",
    "Argue with them, and they cheer up. Agree, and they're bored.",
    "They're truly brave — and like it to be seen.",
    "They dread being thought a coward more than being hurt.",
    "They respect anyone who'll actually fight back.",
    "They remember exactly how many times they've won and lost.",
    "They mistake every disagreement for a duel, and enjoy it.",
    "They'd sooner do something foolish than back down.",
    "They'd forgive a blow far sooner than an insult to their nerve.",
    "They ask whether their name is known where you come from.",
    "Others keep away from a strong opponent. They come closer.",
    "Praise their looks, and they shrug. Praise their skill, and they glow.",
    "You could bait them into anything shaped like a dare.",
    "Again and again they need to prove that they're not afraid.",
    "They'd rather face one worthy foe than a hundred easy ones.",
    "A victory won by a trick gives them no joy.",
    "They keep their promises like debts of honor, because that's what they are.",
    "They're polite to a worthy opponent and rude to a coward.",
    "They're restless in peace and calm in a crisis.",
    "They ask what people are saying about their last fight.",
    "They spare the beaten, and remember who once spared them.",
    "They give their full name to anyone, loudly.",
    "They take on what's too hard for them, just to see if they can.",
    "Say “you won't dare”, and they're already doing it.",
    "They despise a fight won by numbers or by trick.",
    "They keep score of their own failures more harshly than anyone's.",
    "They'll share a victory, but they won't forgive anyone who steals it.",
    "They'd rather be beaten fairly than win by an angle.",
    "They meet insults with a smile and a raised chin.",
    "Their pride is easy to hurt, and they know it.",
    "They'll defend a stranger just to prove the principle of it.",
    "They measure a person by how they lose, not how they win.",
    "Boredom is their enemy; a rival, their favorite gift.",
    "They want their story told honestly — the defeats, too.",
  ],
  martyr: [
    "They keep a quiet tally of everything they've endured for others.",
    "Their sacrifices are never quite as silent as they claim.",
    "They'd rather suffer visibly than be spared quietly.",
    "Whatever happens, they find something to feel guilty about.",
    "They forgive in a way that leaves you feeling worse.",
    "When nobody asks too much of them, they feel they aren't needed.",
    "They dread being forgotten more than being wronged.",
    "There's a wound they display and a wound they hide, and both are real.",
    "Take no notice of them, and they suffer where you can see it.",
    "They remember old wrongs as others remember birthdays.",
    "They love you — and tell you what it costs them.",
    "Praise makes them uneasy; pity, strangely, does not.",
    "They cast themselves as the one who gives and gives and is not seen.",
    "Coldness hurts them more than an insult.",
    "They'd carry your burden and mention it forever, gently.",
    "Suffering, to them, is proof of goodness.",
    "They flinch from kindness that asks nothing in return.",
    "They're used to being the one who was wronged.",
    "They want, more than relief, to be witnessed in their hurt.",
    "Underneath it all: the fear that without their suffering, they'd be nothing.",
    "They refuse help just often enough for you to feel guilty offering.",
    "\"Don't worry about me\" is a sentence they deploy like a hook.",
    "They keep a private ledger of every kindness they gave unthanked.",
    "They speak badly of themselves and wait for you to object.",
    "They'll take the smaller portion, and make sure you notice.",
    "Comfort makes them restless; hardship, oddly, steadies them.",
    "However it ends, they say it was they who suffered.",
    "They apologize for feeling hurt, which somehow hurts you more.",
    "They volunteer for the thankless task, then carry it like a cross.",
    "They complain that nobody values them, and change nothing.",
    "They remember every time they were overlooked, to the date.",
    "Their help always leaves you feeling that you owe them.",
    "They'd rather be pitied than helped, if it came to it.",
    "They tell the story of their sacrifice with practiced, weary modesty.",
    "They give until it hurts, and only then are they content.",
    "They test your love by how much of their suffering you notice unprompted.",
    "Forget to thank them, and they'll do even more.",
    "They're proud of how tired they are.",
    "They forgive you loudly, so that everyone hears.",
    "Behind all this devotion is one wish: to be chosen at last.",
  ],
  exalted: [
    "They keep checking how people are looking at them.",
    "A compliment lands on them like sunlight; they turn to face it.",
    "Being ordinary is the one thing they cannot abide.",
    "They seem very sure of themselves — until someone laughs.",
    "They perform even when they think no one's watching.",
    "They wave criticism away too quickly: it stung.",
    "They need to be the most of something in every room.",
    "Admire them, and they'll agree to almost anything.",
    "They dread the day the admiration stops more than any threat.",
    "They think of themselves whatever others think of them today.",
    "They collect admirers and call them friends.",
    "Praise of a rival upsets them more than an insult.",
    "They always know which side the light is on.",
    "They'd trade almost anything to feel exceptional again.",
    "Faint praise wounds them worse than open scorn.",
    "They mistake being seen for being loved.",
    "As soon as nobody is looking, the smile disappears.",
    "Flatter them, and you can see it working.",
    "They fear mediocrity the way others fear death.",
    "Applause makes them happy — for about an hour.",
    "They tell stories in which they are, always, the most vivid person present.",
    "They can't pass a mirror without fixing something.",
    "They notice the exact moment attention leaves them.",
    "They're generous when there's someone to see it.",
    "They name-drop the way others breathe, casually and constantly.",
    "When someone else is praised, they smile with an effort.",
    "Their ease is rehearsed.",
    "They'd rather be envied than trusted.",
    "They fish for the compliment, then deflect it so you'll say it again.",
    "Entering a room, they pause for a second: has everyone turned round?",
    "They keep their best angle toward whoever matters most.",
    "They love beautiful things — and count themselves among them.",
    "They ask how you liked their speech. Twice.",
    "They remember who applauded and who didn't.",
    "Their gifts always have their name on them.",
    "Their laugh is pitched for the room, not the joke.",
    "They'd forgive cruelty sooner than indifference.",
    "While you speak, they're looking at their reflection in the window.",
    "They share a secret sorrow — and watch what impression it makes.",
    "Beneath the shine, a child still waiting to be told they're special.",
  ],
  caretaker: [
    "They tend to everyone's comfort before their own, reflexively.",
    "Their worth, to them, is measured in how much they're needed.",
    "Say that someone will suffer without them, and they can't refuse.",
    "They notice who's hurting in a room before anything else.",
    "Say you're fine and watch them decide, gently, that you're not.",
    "They'd rather be burdened than useless.",
    "They find it hard to let go of anyone they help.",
    "They dread being unnecessary more than being unloved.",
    "For the people they look after they'd walk into a fire.",
    "They apologize for things that were never theirs to answer for.",
    "While they're worried about you, they'll do almost anything you ask.",
    "They keep giving past the point of sense, and call it love.",
    "If they've promised to help, they'll come even when they're ill.",
    "They'd bandage an enemy's wound, too.",
    "They fear, quietly, being a burden themselves.",
    "They feel safe only where nobody can manage without them.",
    "It's hard to leave them: they do so much for you.",
    "Blame them for anything at all, and they'll believe you.",
    "They tend wounds to avoid tending their own.",
    "Underneath it all: the terror that if they stopped giving, they'd be left.",
    "First they feed you, and only then ask what happened.",
    "They remember your ailments better than you do.",
    "They hover, and call it making sure.",
    "Receiving a kindness visibly unsettles them.",
    "They over-function so no one else has to, then resent that no one does.",
    "They know everyone's troubles and share none of their own.",
    "\"Let me\" is their reflex, before you've even asked.",
    "They mediate every quarrel in the room, needed or not.",
    "They'd cancel their own plans without a second thought, and do.",
    "They keep the remedies, the blankets, the spare everything.",
    "A person in distress pulls them like a tide, even an enemy.",
    "They apologize for the weather, for the wait, for things no one owns.",
    "They measure a day by whether they were useful in it.",
    "They can't rest in a room where someone else is working.",
    "They don't say that they love you. They mend your cloak.",
    "They'll defend the one who wounded them, if that one is hurting.",
    "They tend to everyone's plate before touching their own.",
    "Ask nothing of them and watch them grow anxious.",
    "Other people's troubles keep them awake at night.",
    "Beneath the care, a quiet terror of the day they're not required.",
  ],
  dogmatic: [
    "They have a rule for everything, and reach for it under pressure.",
    "You'll never hear “I'm not sure” from them.",
    "A contradiction in their creed unsettles them more than a threat.",
    "Ask what they feel, and they quote the law.",
    "“Maybe” and “it depends” irritate them.",
    "Being right matters more to them than being happy.",
    "Ask for an exception, and they look as if you'd asked them to steal.",
    "Show them a contradiction in their teaching, and they're at a loss.",
    "If they believe something, they consider it proven.",
    "They dread doubt the way others dread the dark.",
    "Neither a bribe nor tears will help: they look only at the rule.",
    "They straighten a crooked picture on someone else's wall.",
    "They know by heart even the rules nobody follows any more.",
    "A wrong word angers them more than a wrong deed.",
    "The weaker their argument, the louder they repeat it.",
    "A question without an answer frightens them more than a blade.",
    "In an argument they take no notice of feelings.",
    "They need everything to have a reason and a rule.",
    "Consistency is their god, and hypocrisy their unforgivable sin.",
    "At times they seem afraid that the rules were simply made up.",
    "For them there's right and wrong, and nothing in between.",
    "Exceptions offend them more than crimes.",
    "They cite an authority the way others cite experience.",
    "Their routines are sacred, and disruption reads as disrespect.",
    "They correct small errors compulsively, even harmless ones.",
    "They'd sooner lose a friend than concede a principle.",
    "When things are unclear, they look for a stricter rule.",
    "They keep their word rigidly, expect the same, and are often disappointed.",
    "They respect people who never doubt.",
    "They test new people against the code before trusting them at all.",
    "They check whether you know the proper words of a greeting.",
    "They answer very different questions with the same saying.",
    "Having doubted aloud, they quickly correct themselves.",
    "They prefer a harsh rule kept to a kind exception made.",
    "They have an answer for everything, even for what you didn't ask.",
    "They flinch at a joke that treats the sacred lightly.",
    "They'd rather be consistent than merciful.",
    "New evidence unsettles them more than it persuades them.",
    "They keep to a rule even when it no longer makes sense.",
    "Most of all they're afraid of a world without rules.",
  ],
  hermit: [
    "Take a step towards them, and they take one back.",
    "Company seems to cost them something visible.",
    "They talk to you through a half-open door.",
    "Solitude isn't loneliness to them; it's safety.",
    "They have firm opinions on things they've never discussed with anyone.",
    "Tears leave them calm. An uninvited guest does not.",
    "They dread being known more than being disliked.",
    "The bolts on their door are old, but well oiled.",
    "Reach for them and feel them lean away by reflex.",
    "They haven't heard the news everyone else is talking about.",
    "Ask about their family, and they change the subject.",
    "They answer as if every word had to be pulled out of them.",
    "They like books better than people.",
    "Loud feeling makes them retreat, not respond.",
    "A clever question reaches them where a warm one never could.",
    "They fear the crowd more than the blade.",
    "They aren't sad when they're silent: they're simply comfortable.",
    "They've lost the habit of being asked how they are.",
    "They want one thing: for nobody to knock.",
    "Underneath it all: a wound that taught them people cost too much.",
    "They speak rarely, and precisely, as if words were expensive.",
    "Talking about the weather is torture for them.",
    "They watch from the edges of a gathering, rarely the center.",
    "They can do everything themselves, and don't know how to ask.",
    "Touch, even friendly, makes them go still.",
    "They keep few possessions, and know exactly where each one is.",
    "They answer a personal question with a fact.",
    "Crowds read to them as noise, not warmth.",
    "They talk to themselves and don't notice it.",
    "They notice everything and volunteer nothing.",
    "There's only one chair at their table.",
    "After an hour of talk you know nothing about them.",
    "They'd help you gladly, and prefer you didn't stay.",
    "They agree to see you — for exactly ten minutes.",
    "They suddenly answer a question you asked half an hour ago.",
    "Kindness embarrasses them: they don't know where to look.",
    "They leave a gathering without saying goodbye.",
    "They trust the quiet, and distrust anyone who fills it too easily.",
    "A locked door, to them, is a comfort, not a barrier.",
    "They lost someone long ago, and they don't talk about it.",
  ],
  broker: [
    "They see every relationship as an account, open or settled.",
    "Favors, to them, are never free and never forgotten.",
    "They price things — and people — automatically.",
    "It isn't greed: they simply can't bear it when the sums don't add up.",
    "Offer a deal and watch their whole attention arrive at once.",
    "They never throw away an IOU, even an old one.",
    "You speak of feelings, and they wait for you to get to the point.",
    "They dread being in someone's debt more than being disliked.",
    "They haggle over everything, even over what's free.",
    "They remember what everyone owes, to the coin.",
    "A better offer will move them where no appeal ever could.",
    "They remember who paid for dinner last time.",
    "Their loyalty has a price, and they're not ashamed of the figure.",
    "Emotion in a negotiation strikes them as an amateur's mistake.",
    "They'll sell even what they don't have yet.",
    "Threats they weigh; bargains they savor.",
    "They trust arithmetic over affection, every time.",
    "You can buy almost anything from them except a bad trade.",
    "They may forget a request. A contract, never.",
    "Underneath it all: a belief that everything, in the end, has a price.",
    "They open every conversation by finding out what you want.",
    "A free gift makes them suspicious — nothing is free in their world.",
    "There's an “if” in every promise they make.",
    "They look at your boots and rings first, and only then at your face.",
    "They pay for news, and they pay well.",
    "They never say a final no: what if somebody offers more?",
    "A handshake, to them, is a signature.",
    "They never make the first offer if they can help it.",
    "They count the change twice, right in front of you.",
    "They'd rather be respected than liked — respect trades better.",
    "They ask who else wants this, and how much that one would give.",
    "They treat a threat as a negotiating position, not an insult.",
    "They know what everyone in the room is worth, and to whom.",
    "They'll listen to your troubles while the shop is empty.",
    "They deal even with enemies — especially with enemies.",
    "They smile and count at the same time.",
    "They don't quarrel with anyone who may buy something some day.",
    "A good bargain pleases them more than a compliment ever could.",
    "They begin with a small deal, to see whom they're dealing with.",
    "They trust those whom they pay.",
  ],
};

// <READ_HINTS>
/**
 * READ_HINTS — what the players SEE when a Read answers a question about this
 * person: twenty lines for each nature and each question (the user,
 * 2026-11-14: «Дай на кожен архетип, підклас і підказку по 20 стандартних
 * фраз-підказок на наш інсайт на випадок якщо в чаршиті пусто, щоб гравцям
 * було від чого відштовхуватися»). All VEILED, like the signs: they show the
 * thing and never name the nature. For what they hide (Desire, Fear, Price)
 * the line is the hint the players name it from; for what is told straight
 * (key, wall, witnesses) it is how the answer looks in the scene; for "what
 * are they after?" with no Agenda written, it is the answer. English lines are
 * the keys — each client reads them in its own language (i18n-uk.js).
 */
const READ_HINTS = {
  tyrant: {
    desire: [
      "Their eyes rest longest on whoever bows lowest.",
      "They let a silence run until someone else fills it with an apology.",
      "A servant asks leave to speak, and something in their face settles.",
      "They rearrange where people stand before the talk may begin.",
      "They repeat an order they have already seen obeyed, just to watch it obeyed again.",
      "The word \"permission\" comes up more often than the matter itself.",
      "They watch your hands, not your face, when you agree with them.",
      "They ask who else knows — and whether those people asked first.",
      "A lowered gaze from across the room earns a small nod of theirs.",
      "They correct the title you used for them, gently, and wait to hear it again.",
      "They keep the only chair in the room.",
      "When you thank them, they wait, as if the thanks were not finished.",
      "They ask what you would do if they said no — and enjoy the answer.",
      "Their people move before the order is finished, and they notice who was last.",
      "They speak of the city as something that sits in their palm.",
      "They leave you standing a moment longer than courtesy needs.",
      "A door opens only after they have glanced at it.",
      "They ask you to say it again, slower — the part where you ask.",
      "They smile only once: when someone kneels to pick up what they dropped.",
      "Everything they offer comes with the words \"I allow\".",
    ],
    fear: [
      "A stifled laugh somewhere behind them, and their hand closes into a fist.",
      "They glance at their own guards before answering a hard question.",
      "Someone speaks over them, and for a breath they have no words at all.",
      "They will not sit while anyone taller stands near.",
      "A slip of the tongue, and they look to see who heard it.",
      "They send the room away before they ask you for anything.",
      "The story of a ruler who was laughed at is the one they cut short.",
      "Their voice rises only when their own people are listening.",
      "They ask twice whether the doors are shut.",
      "A stumble on the step, and they blame the step, loudly.",
      "They cannot leave a doubt unanswered while a servant is in the room.",
      "You mention how it would look, and they stop arguing about what it is.",
      "They keep their back to the wall and their people in front of them.",
      "A child points at them, and the whole court holds its breath with them.",
      "They rehearse a refusal under their breath before giving it.",
      "They ask who told you they might agree.",
      "An empty place at their table is explained to you before you ask.",
      "The word \"weak\" makes them look at the nearest witness, not at you.",
      "They would rather lose the thing than be seen handing it over.",
      "When their order is questioned, their eyes count the faces in the room.",
    ],
    line: [
      "They see that they were wrong, and talk about something else.",
      "Somebody advises them to apologise, and the room goes quiet.",
      "\"No one has ever heard them say sorry,\" the steward whispers.",
      "Instead of an apology they send a horse. Without any note.",
      "They stand in the doorway, and wait for you to step aside.",
      "\"What's said is said,\" they repeat, even about a trifle.",
      "They change their mind, and say that was the plan all along.",
      "With people there they say \"no\". An hour later, alone, \"very well\".",
      "They bump into you, and wait for you to apologise.",
      "They haven't spoken to their brother for ten years: neither will apologise first.",
      "You say \"that was a mistake\", and hear: \"Who else thinks so?\"",
      "They won't sign the treaty second. Only first.",
      "\"Let's not speak of it again,\" they say. They don't say \"sorry\".",
      "They put their own mistake right, and tell everyone it was yours.",
      "Everyone's waiting for them to give way. They fold their arms.",
      "They're losing the argument, and they start to speak louder.",
      "They pay for the broken vase, but won't admit that they broke it.",
      "\"I forgive. I don't ask to be forgiven.\"",
      "They walk straight through the crowd, and expect it to make way.",
      "You mention the battle they lost, and hear: \"Not in front of people.\"",
    ],
    price: [
      "They look at the floor in front of you, then at their guards, and wait.",
      "\"People give me things on their knees,\" they remark, to no one.",
      "They ask how you would word it if you were asking a favour.",
      "They mention, twice, that the hall will be full tomorrow.",
      "They gesture for more people to come in before you go on.",
      "A petitioner before you bowed deep and got what he came for; they make sure you saw.",
      "They do not name a sum — they name a posture.",
      "\"Ask me properly,\" they say, and settle back to watch.",
      "Their steward quietly clears a space on the floor before the dais.",
      "They speak of gifts and of tribute, and the difference seems to matter.",
      "They want to hear the word \"please\" where their captains can hear it too.",
      "They turn their ring toward you, as if it were waiting for something.",
      "\"It costs nothing,\" they say, \"but your pride.\"",
      "They ask whether you have ever knelt to anyone.",
      "The coin you offer is pushed back across the table, untouched.",
      "They wait for the room to fall quiet, so everyone hears you ask.",
      "They tell you who else begged for this, and how well.",
      "A cushion lies before their seat; they glance at it, then at you.",
      "They would give it gladly — as a mercy, never as your due.",
      "\"Show them how one asks,\" they say, with a nod at their court.",
    ],
    key: [
      "A word of praise for their judgement, and their shoulders come down.",
      "You ask it as a favour, and they lean toward you for the first time.",
      "They repeat your compliment to the room, a little louder.",
      "Their voice warms when you say only they could decide this.",
      "An admiring question, and they answer at twice the length.",
      "They wave the guards back a step when you speak of their wisdom.",
      "You name what they built, and they begin to show it to you.",
      "A flattering word, and the refusal they had ready is put away.",
      "They pour you wine themselves after you call them generous.",
      "They ask what others say of them, and are pleased to be told.",
      "Gratitude given in advance makes them want to deserve it.",
      "You admire the portrait, and the audience runs long.",
      "They grant small things freely to whoever thanks them well.",
      "The harder face softens when you speak as one who looks up.",
      "They finish your praise for you, modestly, and then agree.",
      "You ask their advice first, and the matter is half won.",
      "They keep you close after you say their people love them.",
      "An honest admiration disarms them faster than any argument.",
      "They like to be asked — and it shows in how quickly they answer.",
      "Called merciful, they look for a mercy to give.",
    ],
    wall: [
      "At the first hard word their chin lifts and the room goes cold.",
      "A threat makes them smile — the wrong kind of smile.",
      "You push, and they stop listening and start counting your offences.",
      "\"Or else?\" they repeat, and call the guards a step closer.",
      "A demand turns their maybe into a no they will defend to the end.",
      "They rise from the seat when you raise your voice.",
      "Challenged, they would sooner burn the thing than hand it over.",
      "Their answers get shorter with every ounce of pressure.",
      "You name a consequence, and they name a worse one.",
      "They repeat your threat to the room, so everyone knows what you dared.",
      "Shame makes them cruel, not sorry.",
      "They dig in on a point they did not care about a minute ago.",
      "An ultimatum is answered with the door — yours.",
      "They let you finish the threat, then ask if that was all.",
      "The more you force it, the more it becomes a matter of principle.",
      "They look past you, to their captain, the moment you press.",
      "A raised hand of yours, and every blade in the hall is half drawn.",
      "They quote your hard words back at you, colder.",
      "Cornered, they grow calm; it is not a good sign.",
      "They would rather be feared for refusing than thanked for giving in.",
    ],
    audience: [
      "They check who is listening before they answer.",
      "With their people in the room, every answer is a little harder.",
      "They agreed easily in the corridor; in the hall they frown at the same words.",
      "A captain steps in, and their half-smile is gone.",
      "They speak to you, but for the benefit of the benches.",
      "\"Not here,\" they say under their breath, and then louder: \"No.\"",
      "Alone, they asked your opinion; before the court they give you orders.",
      "They glance along the row of faces each time they concede a word.",
      "The more witnesses arrive, the straighter they sit.",
      "They wave the scribes out before saying anything kind.",
      "A yes of theirs is something no servant has ever seen given.",
      "They would bargain in a cellar and refuse in a throne room.",
      "Their eyes go to the gallery before they go to you.",
      "They cut you short the moment a second listener appears.",
      "In company they answer the rank, not the person.",
      "A whispered word gets further with them than a spoken one.",
      "They cannot be seen to change their mind; in private they just did.",
      "They rise to end the audience when the doors open wide.",
      "Every concession waits until the last witness has left.",
      "They ask you to walk with them — away from the others.",
    ],
    intent: [
      "They want you to ask — out loud, where it can be heard.",
      "They want it known that the decision is theirs alone.",
      "They are looking for someone to make an example of.",
      "They want to learn who sent you, and whether that one bows to them.",
      "They want this over before their rival hears of it.",
      "They mean to see how far you will bend before they answer.",
      "They want you in their debt by the time you leave.",
      "They want your name on their side, where others can see it.",
      "They are deciding whether you are a servant or a threat.",
      "They want the room to see you wait.",
      "They need something done, and nobody may know that they're behind it.",
      "They mean to keep you here until someone else arrives.",
      "They want to hear you say they were right.",
      "They want to know what you fear — it is how they hold people.",
      "They are measuring whether you can be ordered, or only asked.",
      "They want a show of loyalty from someone, and you will do.",
      "They want the old insult paid for, by anyone at hand.",
      "They want you gone — but not before you have thanked them.",
      "They are testing whether their word still frightens.",
      "They want quiet in their house, and will pay for it in other people's pride.",
    ],
  },
  machiavellian: {
    desire: [
      "They ask what you know before they say what they want.",
      "A stray remark of yours is repeated back, slowly, as if being filed away.",
      "They brighten at the mention of someone else's secret.",
      "They offer help nobody asked for, and watch who takes it.",
      "Their questions circle one name and never land on it.",
      "They would rather hear who owes whom than what anything costs.",
      "A letter on the desk is turned face down, unhurriedly.",
      "They smile when two guests at the far table begin to quarrel.",
      "They keep you talking about yourself; the cup is refilled each time you stop.",
      "They collect small promises the way others collect coins.",
      "They ask what you would give to have it settled quietly.",
      "The door they stand by is the one everyone must pass.",
      "They never ask for the thing itself — only for what it would open.",
      "A debt mentioned in passing makes them look up from the page.",
      "They are glad to be underestimated, and help you do it.",
      "They want to know who you would rather not meet here.",
      "They trade a small truth of theirs for a larger one of yours.",
      "They leave a gap in the talk exactly where a confession would fit.",
      "When you hesitate, they lean in — hesitation is what they came for.",
      "They count the people in the room, and then the people each of those could reach.",
    ],
    fear: [
      "For a moment they do not have an answer ready, and it frightens them.",
      "They ask who taught you to play like that.",
      "You know something you should not, and their fingers stop moving.",
      "They laugh a beat too late at a joke about being fooled.",
      "They check the seal on a letter they sealed themselves.",
      "A plan of theirs is finished by someone else, aloud, and they go pale.",
      "They keep asking what you want, as if not knowing were unbearable.",
      "They watch your hands when you shuffle papers that are not yours.",
      "An unexpected kindness makes them look for the hook in it.",
      "They change seats so that no one sits behind them.",
      "\"Who else is in this?\" they ask, too lightly.",
      "The name of the one who once outwitted them is never spoken in this house.",
      "They go quiet when you answer a question they had not asked yet.",
      "They cannot stand a silence they did not arrange.",
      "A servant they do not recognise makes them stop mid-sentence.",
      "They ask to see the contract again, though they wrote it.",
      "They hate a game whose rules they learn last.",
      "You smile as if you knew, and they begin to wonder what.",
      "They test every gift for what it is meant to buy.",
      "They would forgive an enemy sooner than someone who saw through them.",
    ],
    line: [
      "They tell you half, and don't hide it: \"The rest some other time.\"",
      "They answer every question but one. That one they seem not to hear.",
      "\"That's all I know,\" they say, after a long pause.",
      "They've told two of their people two different stories.",
      "They fall silent just before the most important part.",
      "They tell you a secret, but not the one you asked about.",
      "They show you a letter, and cover the last lines with a finger.",
      "You ask about their plan, and hear: \"Who else is asking?\"",
      "Even their friends don't know what they're planning.",
      "They draw you a map, and admit that one road is missing.",
      "\"You don't need to know that,\" they say, kindly.",
      "Their servants don't know what the others are doing.",
      "They let you read a note, and burn it at once.",
      "\"You've guessed half of it. Which half, I won't say.\"",
      "They ask you to trust them, but won't say why you should.",
      "All their notes are in a cipher that only they can read.",
      "They hear a false rumour about themselves, and don't deny it.",
      "You ask them outright, and they laugh: \"Just like that?\"",
      "\"Later,\" they say, about the same thing for the third time.",
      "They warn you of danger, but won't say how they know.",
    ],
    price: [
      "\"Nothing now,\" they say. \"One day I'll ask you for something.\"",
      "They write nothing down, and remember everything.",
      "They wave the coin away and ask for your word instead.",
      "A favour, they explain, is worth more when it has no date on it.",
      "They ask where you can be found, a year from now.",
      "\"We'll call it a kindness between friends,\" they say, and do not smile.",
      "They want your name in their ledger, in your own hand.",
      "They tell you about the last person who owed them, and how gladly that one paid.",
      "They name no price, and somehow that is the price.",
      "They ask what you are good at, as if taking stock.",
      "\"You'll know when I need it,\" they say, already turning away.",
      "They would rather have you owing than paid up.",
      "They ask for a small thing, so that asking for a larger one will come easier.",
      "The door is held open for you, and they tell you it will not always be.",
      "They offer more than you asked for, and note that you accepted.",
      "\"Let's not speak of payment,\" they say, which is how they speak of it.",
      "They ask who else you are indebted to, and seem to weigh the queue.",
      "A token is pressed into your hand: you are to return it when asked.",
      "They do it at once — and the speed of it feels like a hook.",
      "They want one promise, unnamed, and they want it before you leave.",
    ],
    key: [
      "You admit you are out of your depth, and they relax into the chair.",
      "A small concession of yours, and they start explaining how things really work.",
      "They show a card they did not need to show, to enjoy your surprise.",
      "Let them win a point, and they hand you two without noticing.",
      "Your worry is plain on your face, and they hurry to offer a way out.",
      "They grow generous the moment they believe you need them.",
      "You ask them to teach you, and the lesson gives away the plan.",
      "A crack in your voice, and they reach for it like a hand for a purse.",
      "They cannot resist finishing the move for someone who fumbles it.",
      "Seeming helpless gets further with them than seeming clever.",
      "They boast, a little, when they think the game is already theirs.",
      "You let them correct you, and they correct you right into what you wanted.",
      "Their guard drops with the last of your pride.",
      "They take the bait because it flatters their skill.",
      "\"Poor thing,\" they say — and tell you what no one was meant to hear.",
      "An honest fear of yours buys more than a clever lie.",
      "They explain the trap to you, so sure you are already in it.",
      "You ask for mercy, and they are too pleased to refuse.",
      "They move their best piece forward once you seem beaten.",
      "Being needed by a weaker player is the one sweetness they allow themselves.",
    ],
    wall: [
      "You lay out the facts, and they rearrange them into a different story.",
      "Every question of yours is answered with a better one.",
      "Cross-examined, they become calmer, almost fond.",
      "They agree with your logic, step by step, into the opposite conclusion.",
      "You catch a contradiction; they thank you and use it.",
      "An argument is a game they have played longer than you.",
      "They watch you reason, and learn more from that than from your words.",
      "Proof is weighed, admired, and set aside.",
      "The tighter your case, the wider their smile.",
      "They concede the point and keep the prize.",
      "Pinned by a question, they answer a different one, beautifully.",
      "They ask you to define your terms, and you never get them back.",
      "Your offer is examined for what it says about your position.",
      "They would rather lose an hour in debate than give a straight reply.",
      "They let you prove it, then ask who you have proved it to.",
      "Each clever point of yours costs you something they now know.",
      "They are never more themselves than when being questioned.",
      "The trap in your reasoning is found before you close it.",
      "They nod along to the terms and leave with better ones.",
      "\"Interesting,\" they say, and you have just been read.",
    ],
    audience: [
      "They say nothing of substance until the last servant has left.",
      "In company they are charming and agree to nothing.",
      "\"Shall we walk?\" they ask, the moment the talk turns real.",
      "They lower their voice when a third person comes within earshot.",
      "A crowded room makes them vague; a closed one makes them precise.",
      "They speak in pleasantries until the door clicks shut.",
      "Witnesses are for other people's promises, never their own.",
      "They would not be seen wanting anything.",
      "With others watching, their answer is always \"we shall see\".",
      "They take your arm and steer you to the window, away from the table.",
      "An audience turns their yes into a pleasant nothing.",
      "They keep the real offer for the carriage ride.",
      "A listener at the door, and the talk becomes about the weather.",
      "They deal the way others pray: alone, and in a low voice.",
      "Asked in public, they laugh it off; asked in private, they name terms.",
      "They glance at the gallery and change the subject.",
      "What is said before others, they treat as never said.",
      "They leave the feast early, and let you know which door.",
      "They are generous with words in a hall and with deeds in a cellar.",
      "They wait for the music to start before they answer you.",
    ],
    intent: [
      "They want to learn what you know, and give nothing for it.",
      "They want you owing them before the night is over.",
      "They are finding out whose side you are on, without asking.",
      "They want you to carry a word to someone, believing it your own idea.",
      "They are stalling until a messenger comes back.",
      "They want two of their rivals at each other's throats, and you between them.",
      "They mean to find what you would lie about.",
      "They want this conversation never to have happened.",
      "They want to be the one you come to next time.",
      "They are testing whether you can keep a secret, with one that does not matter.",
      "They want to know who else has asked.",
      "They mean to leave with more than they came with, whatever is agreed.",
      "They want you to think you won.",
      "They are looking for the one thing you cannot afford to lose.",
      "They want a favour they can call in at the worst possible hour.",
      "They want to see who you look at when you are unsure.",
      "They want your trust — it spends better than coin.",
      "They are deciding whether you are a piece or a player.",
      "They want the blame for something to land elsewhere.",
      "They want to hear the offer you have not made yet.",
    ],
  },
  duelist: {
    desire: [
      "They size up everyone who enters, and look bored by most.",
      "Their hand finds the hilt whenever a famous name is spoken.",
      "They ask who the best is here — and whether that one would accept.",
      "An old scar is shown like a medal, with the story of who gave it.",
      "They brighten when you refuse to step aside.",
      "They ask whether anyone will be watching.",
      "An easy win leaves them sour for the rest of the evening.",
      "They know by name everyone who has ever bested them.",
      "Talk of a tournament pulls them forward in the chair.",
      "They toast an enemy who fought well, and mean it.",
      "They look for the crowd before they look for the exit.",
      "They ask what you are best at, hoping it is the same thing.",
      "Praise for a rival stings them into wanting a rematch.",
      "They keep a trophy where every visitor must pass it.",
      "A fair fight offered is the only gift that makes them smile.",
      "They would cross the city to be told they were the better one.",
      "They tell the tale of their hardest fight, and it is the one they nearly lost.",
      "Their eyes follow whoever moves well.",
      "They ask whether songs are made about people like you.",
      "An equal is rarer to them than a friend, and wanted more.",
    ],
    fear: [
      "You look past them at someone else, and their jaw sets.",
      "Being told \"not worth my time\" is the one thing they cannot laugh at.",
      "They stiffen when a veteran calls them \"child\".",
      "A challenge of theirs goes unanswered, and they repeat it louder.",
      "They cannot bear to be the one nobody remembers from the fight.",
      "A yawn from across the table lands harder than an insult.",
      "They ask twice whether their name was mentioned.",
      "When you decline to compete, they look almost wounded.",
      "Someone offers to \"go easy\", and the cup cracks in their grip.",
      "They hate a victory handed over more than any defeat.",
      "They keep glancing at the one person here who did not greet them.",
      "\"Who?\" asked about them in earnest drains their colour.",
      "They would take a beating over a shrug.",
      "A list of champions read aloud, and they wait for a name that does not come.",
      "They bristle when thanked for \"trying\".",
      "Pity in someone's eyes makes them reach for a blade.",
      "They ask if their old rival ever speaks of them.",
      "The seat at the lower table is refused before it is offered.",
      "They cannot stand to be watched by no one.",
      "An opponent turns their back mid-challenge, and something in them breaks.",
    ],
    line: [
      "They walk round you, so as to talk face to face.",
      "Somebody asks: \"Scared?\" And they're already on their feet.",
      "You stumble in a fight, and they wait for you to get up.",
      "\"Turn round,\" they say to an enemy who has his back to them.",
      "They could have set an ambush, and wouldn't: \"That's not how it's done.\"",
      "First they pick up the glove thrown at their feet, then ask what it's about.",
      "They wake a sleeping enemy, and hand him a sword.",
      "At the words \"hired killer\" they make a face.",
      "They once fought a duel with a fever, because they'd already agreed to it.",
      "You drop your weapon, and they wait for you to pick it up.",
      "\"Where and when?\" they ask, before you've explained why.",
      "Their friends tell them to ignore the challenge. They can't.",
      "Coming up behind you, they cough, so as not to startle you.",
      "\"He shot him in the back,\" they say of somebody, and spit.",
      "Three men are beating one, and they go to help the one.",
      "\"Better to lose face to face than to win from behind.\"",
      "Before they draw their sword, they make sure that you can see it.",
      "A child with a wooden sword challenges them. They bow, and accept.",
      "The sun's in your eyes, and they offer to change places.",
      "They remember every challenge they've had, and they've accepted them all.",
    ],
    price: [
      "\"Beat me at something first,\" they say, and clear the table.",
      "They ask what you can do that they cannot.",
      "They push the purse back and nod toward the yard.",
      "\"Earn it,\" they say, loud enough for the room to hear.",
      "A pair of practice blades is brought out before you finish asking.",
      "They name no sum — they name a contest.",
      "They want it done where people can see who won.",
      "They ask who here would vouch that you are worth the bout.",
      "They offer you the choice of game, and seem to mean it.",
      "\"I give nothing to those I have not measured,\" they say.",
      "They roll a sleeve, set an elbow on the table, and wait.",
      "The favour is yours, they say, if you are still standing after.",
      "They would lose gladly, as long as it was a real fight.",
      "A wager is proposed, and the stake is your request.",
      "They call the others over to watch before they hear the rest.",
      "\"Show me,\" is all they answer.",
      "They respect a price paid in sweat; gold bores them.",
      "They ask what you are willing to risk for it, in front of everyone.",
      "The door stays shut until someone has been tested.",
      "They point at the mark on the far wall and hand you a knife.",
    ],
    key: [
      "A dare makes them grin before you have finished it.",
      "\"Unless you can't,\" you say — and they are already on their feet.",
      "A hard word, said to their face, wakes them up.",
      "They answer a challenge the way others answer a greeting.",
      "You refuse to lower your eyes, and they like you for it.",
      "Told it cannot be done, they ask where and when.",
      "An open threat is taken as an invitation.",
      "They lean in when the talk turns rough.",
      "Shame them before the hall, and they will do the thing to prove you wrong.",
      "They respect a demand; a request makes them shrug.",
      "You name the stakes aloud, and they double them.",
      "A slap of the glove on the table gets you their whole attention.",
      "They cannot leave \"prove it\" unanswered.",
      "Push, and they push back with something like joy.",
      "They trust a person who will stand up to them.",
      "Honour invoked, and they have no way to say no.",
      "They warm to whoever calls them out by name.",
      "A cold stare is met, held, and then saluted.",
      "The harder you come at them, the more they listen.",
      "\"Anyone can refuse,\" you say, and they agree out of spite.",
    ],
    wall: [
      "A plea makes their lip curl.",
      "You speak of your troubles, and they look for someone else to talk to.",
      "Tears earn you a turned shoulder.",
      "They hear \"please\" as \"I am beneath you\" — and agree.",
      "Flattery slides off them; they have heard it from losers.",
      "You play small, and they treat you as small.",
      "An appeal to pity ends the audience.",
      "They have no patience for a soft voice.",
      "Kind words make them suspect a trick.",
      "Beg, and whatever respect they had for you is spent.",
      "They wave away your gratitude as if it were smoke.",
      "A trembling hand is the last thing they will bargain with.",
      "Charm leaves them cold; they have a mirror for that.",
      "They would rather be cursed than cried at.",
      "You ask for mercy, and they hear an insult to the fight.",
      "Sympathy offered to them is handed back like a bad coin.",
      "They stop listening at the first sigh.",
      "A weak excuse is punished harder than a bold lie.",
      "They turn to the window while you plead.",
      "The softer you come, the harder they get.",
    ],
    audience: [
      "A crowd gathers, and they stand a little taller.",
      "With people watching, a no becomes impossible for them.",
      "They repeat your words for the benches: \"You all heard that.\"",
      "Alone they shrug; before the hall they accept.",
      "They look for witnesses before they answer a dare.",
      "The louder the room, the bolder their promises.",
      "An audience turns your request into a challenge they must meet.",
      "They wave more people in: \"Let them see.\"",
      "In private they are almost reasonable; in public, magnificent.",
      "They cannot be seen backing away, and everyone knows it.",
      "Their answer comes quicker when the gallery leans in.",
      "They would refuse you in a corridor and oblige you in a square.",
      "Someone starts to chant their name, and the matter is decided.",
      "They speak to the back row as much as to you.",
      "A dare made quietly is a dare they can ignore.",
      "They take the floor the moment there is a floor to take.",
      "With eyes on them they keep their word to the letter.",
      "They ask you to say it again, for those who came late.",
      "An empty hall takes the fire out of them.",
      "They bow to the room before they answer you.",
    ],
    intent: [
      "They want to know if you are worth their time.",
      "They are looking for a reason to test you.",
      "They want the room to see them win something tonight.",
      "They want an old slight answered, and you will serve.",
      "They are waiting for someone here to make the first move.",
      "They want a rival's name dragged into the talk.",
      "They mean to find out how you stand when pushed.",
      "They want a story worth telling by morning.",
      "They are bored, and want you to cure it.",
      "They want to be asked for the hard thing, not the easy one.",
      "They want to see who flinches.",
      "They are deciding whether you are an opponent or an audience.",
      "They want their honour seen to be whole.",
      "They want to hear what is said about them elsewhere.",
      "They want to settle it now, in front of whoever is here.",
      "They are measuring your friends as much as you.",
      "They want a second for a quarrel that is coming.",
      "They want you to stop being polite.",
      "They want proof that the tales about you are true.",
      "They want something that cannot be bought, and are hoping you brought it.",
    ],
  },
  martyr: {
    desire: [
      "They sigh, and then check whether anyone heard.",
      "They tell you how little they slept before you have asked how they are.",
      "The heaviest tray is theirs, carried where the whole room can see.",
      "They list what they gave up, in the order it hurt.",
      "They wave thanks away, and wait for it to be offered again.",
      "They sit in the draught and mention the draught.",
      "A bandaged hand rests on the table, palm up.",
      "They want you to know it was no trouble, at length.",
      "They linger in the doorway until someone asks what is wrong.",
      "They speak of their burdens in the voice others keep for prayers.",
      "They keep count of every favour, and recite it without being asked.",
      "They choose the hardest chair and decline a cushion twice.",
      "Their smile is brave, and held a little too long.",
      "They ask who will notice when they are gone.",
      "The story they return to is always the one where they suffered for others.",
      "They do the work no one wants, slowly, in the middle of the room.",
      "They brighten when a newcomer asks about the scar.",
      "\"Don't mind me,\" they say, and stay exactly where they will be minded.",
      "They want a witness more than they want relief.",
      "They pause before the worst part, to be sure you are listening.",
    ],
    fear: [
      "You look away mid-story, and they lose the thread entirely.",
      "An unmoved face makes them try the story again, sadder.",
      "The room empties, and their shoulders drop with no one to see.",
      "\"We managed without you,\" someone says, and they go white.",
      "They cannot bear a thank-you that ends the matter.",
      "They talk faster as you reach for the door.",
      "A shrug in answer to their sacrifice silences them for the evening.",
      "They ask if anyone has asked after them.",
      "They dread being told that it never cost them anything.",
      "Left to eat alone, they do not eat.",
      "They flinch when their trouble is called small.",
      "A helper who does it quicker and says nothing is their nightmare.",
      "They keep the candle lit, in case someone comes to see them wait.",
      "They cannot stand a yawn during the telling.",
      "\"Nobody asked you to,\" lands like a blow.",
      "Their voice thins when no one protests their leaving.",
      "They watch faces for the moment the pity fades.",
      "A cheerful room unsettles them more than a cruel one.",
      "They fear the day their pain is old news.",
      "They would rather be blamed than overlooked.",
    ],
    line: [
      "You reach for the basket, and they grab it first.",
      "\"I'll do it,\" they say, before anyone has asked who will.",
      "Three people stand idle, and they carry the chairs alone.",
      "You wash the dishes, and they wash them all again.",
      "They won't give anyone the key to the pantry: \"I'll fetch it.\"",
      "\"It's quicker if I do it,\" they say. It isn't quicker.",
      "You offer to help. They thank you, and go on alone.",
      "They're dragging a sack that two people ought to carry.",
      "Somebody else wants to sit with the sick man tonight, and they're offended.",
      "They give you the light bag, and carry the heavy ones themselves.",
      "On the list of chores there's only one name: theirs.",
      "\"I've been helped before. It was all done wrong.\"",
      "\"You rest,\" they say, though they can hardly stand.",
      "Their shoulder hurts, but they won't give you the sack.",
      "Somebody else is being scolded, and they say: \"It's my fault.\"",
      "Their family has stopped offering to help. It's no use.",
      "They were sent a helper. They gave him tea, and sent him home.",
      "They listen to advice, but they won't accept help.",
      "You pick up the broom, and they take it out of your hands.",
      "They're ill, and they've got up to work all the same.",
    ],
    price: [
      "They wait for you to say what it will cost them — in so many words.",
      "\"You know what this means for me,\" they say, and pause for the answer.",
      "They will do it, once you have admitted how hard it is for them.",
      "They ask you to remember this, and seem to mean for a long time.",
      "They take no coin; they take your acknowledgement, aloud.",
      "\"Say it,\" they murmur, \"so I know you understand.\"",
      "They agree, and add that they will not let you forget it.",
      "A favour from them comes with a story you will hear again.",
      "They want it said before the others what they are giving up.",
      "They name the nights it will cost, one by one, and watch your face.",
      "\"I ask for nothing,\" they say; the look says otherwise.",
      "They will carry it — and remind you who is carrying it.",
      "The yes is given like a wound shown.",
      "They want a debt of gratitude, with no end date.",
      "They ask whether you will tell people what they did.",
      "\"After this,\" they say, \"you will owe me a little kindness.\"",
      "They do not bargain; they keep a tally.",
      "They would be paid in guilt, and count it carefully.",
      "They sigh the terms rather than speak them.",
      "They need to hear that no one else would have done it.",
    ],
    key: [
      "A flat order, with no thanks, and they are already rising to do it.",
      "You say only what is expected of them, and they nod like someone relieved.",
      "Cold duty moves them where warmth only feeds the sighing.",
      "\"It has to be done, and it is yours to do,\" gets no argument.",
      "They work fastest for the one who does not look impressed.",
      "An unmoved face makes them drop the performance and pick up the task.",
      "You refuse them an audience for the sigh, and the sigh stops.",
      "They respect a demand they can suffer under.",
      "Told plainly that it is their place, they take the place.",
      "A hard word steadies them; a soft one sets them off again.",
      "They do it for the one who expects it, to be the one who always does.",
      "No thanks offered, and somehow that is what they wanted.",
      "You name the task and turn away; behind you, they begin.",
      "Stern expectation gets a straight back and no speech.",
      "They cannot refuse a burden laid on them without ceremony.",
      "\"You know your duty,\" ends the conversation in your favour.",
      "The less you seem to care, the more they must show they do.",
      "A cool demand gives them the role they are best at.",
      "They stop bargaining when you stop sympathising.",
      "Pressed without anger, they yield without a scene.",
    ],
    wall: [
      "Your sympathy makes the list of their troubles longer.",
      "You offer to help, and they explain why no one can.",
      "A kind word is the cue for a second sigh.",
      "They push the offered cushion away and suffer louder.",
      "The warmer you are, the further the matter drifts from what you asked.",
      "Comfort is taken as proof that it is as bad as they said.",
      "They refuse your help, and resent you for not insisting.",
      "Pity feeds them; nothing gets done on that meal.",
      "You say you understand, and they tell you that you cannot.",
      "A gentle plea turns the talk to what they have already given.",
      "They weep a little, and your request is forgotten in the tending.",
      "Offered rest, they speak of everything rest would leave undone.",
      "Kindness makes them the wounded one, and you the one who owes.",
      "They cannot be thanked into it; thanks only starts the story.",
      "Your charm is met with a brave, tired smile and no answer.",
      "They take your hand, and your errand goes nowhere.",
      "An apology is accepted at length and changes nothing.",
      "The more you care, the more there is to care about.",
      "They turn every warm word into a debt you already owe.",
      "Soft-hearted asking gets you an evening and not the thing.",
    ],
    audience: [
      "With people watching, they give more than was asked, and say so.",
      "A full room makes their yes easier and their sigh louder.",
      "They wait for the others to gather before they agree.",
      "Alone they hesitate; before company they offer.",
      "\"Let it be known,\" they say, and then do it.",
      "They glance round to be sure the sacrifice is seen.",
      "An onlooker's gasp is worth more to them than your thanks.",
      "They take up the burden in the middle of the hall.",
      "In private the favour is small; in public it becomes a martyrdom, gladly.",
      "They speak up when the door is open and neighbours are passing.",
      "A sacrifice no one sees is one they put off.",
      "They choose the feast day for the hard thing.",
      "Asked before witnesses, they cannot be the one who said no.",
      "They let the crowd talk them into it, and look grateful.",
      "The more eyes on them, the nobler the giving.",
      "They repeat the cost for those at the back.",
      "An empty room gets a shrug; a chapel full gets a yes.",
      "They pause until everyone has turned to look.",
      "They would give you the coat off their back, if the street were watching.",
      "They ask you to stay for supper, so the others can hear it told.",
    ],
    intent: [
      "They want you to see what it costs them.",
      "They want someone to stay and listen a while longer.",
      "They are waiting for you to ask what is wrong.",
      "They want it remembered who held this house together.",
      "They want you to feel you could have come sooner.",
      "They mean to be asked, so that giving is a gift and not a duty.",
      "They want the hardest task to be given to them.",
      "They are looking for someone to be grateful.",
      "They want the others to notice how tired they are.",
      "They want to be told they have done enough — and not to believe it.",
      "They want you to refuse their help, so they can insist.",
      "They are keeping you here: an empty evening frightens them.",
      "They want an old sacrifice of theirs spoken of again.",
      "They want to carry your trouble, visibly.",
      "They want someone to say \"you shouldn't have\".",
      "They are finding out whether you would do the same for them.",
      "They want to have someone to wait up for.",
      "They want your promise that you'll come again.",
      "They want no one to think they complained.",
      "They want to be needed for the worst of it.",
    ],
  },
  exalted: {
    desire: [
      "They pause after every clever line, waiting for the room.",
      "Their eyes go to whoever has not looked at them yet.",
      "They know which seat catches the light.",
      "A compliment is accepted like rent that was due.",
      "They ask what people are saying about last night.",
      "They tell the story of their triumph, and add a detail each time.",
      "Their laugh is aimed at the far end of the hall.",
      "They touch the medal at their collar when the talk drifts elsewhere.",
      "They want to know if a song has been written yet.",
      "They glow when a stranger knows their name.",
      "They repeat the kindest thing ever said of them as if quoting scripture.",
      "They turn their good side to the door.",
      "An admirer's letter is left open on the table.",
      "They would rather be adored by ten than obeyed by a hundred.",
      "They ask you what you thought, and wait for only one answer.",
      "They linger where the applause was loudest.",
      "Their portrait hangs opposite the entrance.",
      "They forgive anything said by someone who is looking up at them.",
      "They enter last, so that the room is already full.",
      "They hunger for the moment a crowd says their name together.",
    ],
    fear: [
      "Someone else is praised, and their smile holds a breath too long.",
      "They ask who that newcomer is, lightly, three times.",
      "The room turns toward another voice, and they talk over it.",
      "A younger face in the doorway makes them check the mirror.",
      "They cannot stay in a room where they are not the story.",
      "They count the guests at a rival's table.",
      "A joke that lands better than theirs sours the evening.",
      "\"Before your time,\" someone says, and they go very still.",
      "They hate the quiet after a line that did not land.",
      "They move to stand between you and whoever you were admiring.",
      "Their hands shake a little when the applause is for the wrong person.",
      "They ask whether the other one was really that good.",
      "A forgotten title makes them correct you at once.",
      "They leave early from any feast they do not host.",
      "The old programme with their name at the top is kept under glass.",
      "They need to hear that no one has replaced them.",
      "They watch the door as if someone brighter might walk in.",
      "A crowd cheering in the next street draws them to the window, frowning.",
      "They dread the word \"once\".",
      "They cannot bear to be second on any list.",
    ],
    line: [
      "They step forward, so that only they can be seen.",
      "They begin the story with \"we\", and end it with \"I\".",
      "There were two names on the poster. The other is painted over.",
      "Somebody starts a song, and they sing louder than he does.",
      "They tell you about a duet, but not who sang it with them.",
      "You praise the musicians, and it's they who say \"thank you\".",
      "They have the second chair taken off the stage.",
      "\"And who'll be standing next to me?\" they ask, displeased.",
      "You begin to tell of your own success, and they interrupt.",
      "The whole troupe takes a bow, and they stand a step in front.",
      "\"The two of us on stage? How sweet. No.\"",
      "They know exactly who was applauded longer.",
      "A child joins in the song, and they sing louder.",
      "\"You may stand beside me. Only don't speak.\"",
      "The toast is to everyone, and they stand up to answer it.",
      "In every group portrait they're in the middle.",
      "\"My stage partner? Very modest. Nobody remembers her.\"",
      "Somebody else is telling a story, and they yawn.",
      "\"And who else have you invited?\" The answer makes them frown.",
      "They offer you a part. Without a single word in it.",
    ],
    price: [
      "\"And you'll tell them it was my doing,\" they say, already pleased.",
      "They want their name spoken first when the tale is told.",
      "They ask where you will stand when they announce it.",
      "The favour is free; the credit is not.",
      "They rehearse, aloud, how you will thank them before the others.",
      "They want a toast — yours, to them, at the high table.",
      "\"Let it be said that I was generous,\" they murmur.",
      "They ask if a herald could be found by evening.",
      "They will do it, if the story has them at the centre.",
      "They want you to back their version, whatever happens.",
      "They wave away coin and ask for a public word.",
      "\"You'll wear my colours when you do it,\" they decide.",
      "They need the room to know whose idea it was.",
      "They ask whether you write, and whether you could write about this.",
      "The price is your applause, led from the front.",
      "They want it done in their name, loudly.",
      "They frown at \"we\" and wait until you say \"you\".",
      "A plaque, they suggest, would not be too much.",
      "They want to be thanked in front of the one they envy.",
      "They give gladly whatever will be remembered as theirs.",
    ],
    key: [
      "One honest word of admiration, and they are yours for the evening.",
      "You look at them as if the room were empty, and they melt.",
      "They lean into praise the way a cat leans into a hand.",
      "Ask them how they did it, and the door is open.",
      "A sigh of wonder gets you further than an hour of argument.",
      "They cannot say no to someone who has just called them brilliant.",
      "Your attention, undivided, is a coin they always take.",
      "They grow generous in the warmth of being adored.",
      "You remember a line of theirs, and they remember you.",
      "They offer more than you asked, to hear you gasp again.",
      "A request wrapped in worship is a request already granted.",
      "They turn their whole chair toward the one who admires them.",
      "\"Only you could,\" you say, and they prove it.",
      "They forgive lateness, rudeness, anything, for a sincere compliment.",
      "Sudden warmth catches them with no defence at all.",
      "They keep you beside them once you have praised them well.",
      "A fan's shy question is answered like a queen's command.",
      "They bloom when you ask for the story again.",
      "Adoration makes them want to deserve it, at once.",
      "They say yes while they are still smiling at what you said.",
    ],
    wall: [
      "A word of criticism, and the warmth leaves the room.",
      "They hear a correction as an attack.",
      "A joke at their expense is answered with ice, then with fire.",
      "You doubt them, and they will never forgive the doubt.",
      "Pushed, they make a scene of being wronged.",
      "They do not weigh a threat; they are insulted by it.",
      "Told they are wrong, they call for someone who will say they are right.",
      "A hard word turns their charm off like a lamp.",
      "They answer a challenge by turning to their admirers.",
      "Demands make them deaf, and loud.",
      "You shame them, and the whole hall hears what you are.",
      "Their voice climbs with every blunt truth.",
      "They cannot bargain while they are being judged.",
      "A sneer is repaid for years.",
      "They storm out rather than stand corrected.",
      "Pressure makes them brittle, then cruel.",
      "They gather the room against you with one wounded look.",
      "\"How dare you\" is the whole of their answer.",
      "They remember the insult long after they have forgotten the request.",
      "Any force aimed at them becomes a performance about them.",
    ],
    audience: [
      "With an audience, they give grandly and at once.",
      "A full hall makes their yes a spectacle.",
      "They look round to see who is watching before being kind.",
      "In private they haggle; in public they bestow.",
      "They raise their voice so the generosity carries.",
      "An onlooker is all it takes to make them magnanimous.",
      "They wait for the hush, then grant it with a flourish.",
      "The more faces, the larger the gift.",
      "They cannot be seen to be small.",
      "They call for wine and witnesses before they answer.",
      "Asked alone, they frown; asked before the court, they beam.",
      "They turn the favour into a speech.",
      "A gasp from the gallery doubles what they offer.",
      "They love to refuse nothing where everyone can see.",
      "They keep you waiting until the room is full.",
      "In an empty corridor they are almost stingy.",
      "They give you their own cloak, having checked the balcony.",
      "They announce the kindness before they do it.",
      "Every yes of theirs is played to the back row.",
      "The crowd's approval is the only seal their promises need.",
    ],
    intent: [
      "They want to be admired by you before anything else is discussed.",
      "They want you to tell others what you saw here.",
      "They are looking for a new face in their circle.",
      "They want the evening to be about them again.",
      "They want to hear that their rival is slipping.",
      "They mean to be thanked, publicly, for something.",
      "They want you to stay for the performance.",
      "They are fishing for a compliment, and will wait.",
      "They want their story told in a place they have never been.",
      "They want you on their arm when they enter.",
      "They want the insult from last season forgotten — or avenged.",
      "They are deciding whether you make them look better or worse.",
      "They want a gift worth showing.",
      "They want to be asked for help, so they can be gracious.",
      "They want proof they are still loved.",
      "They want the others in the room to envy this conversation.",
      "They want your loyalty, and they want everyone to hear of it.",
      "They are keeping you close, to keep you from someone else.",
      "They want to end the night on applause.",
      "They want one more person who will say their name with awe.",
    ],
  },
  caretaker: {
    desire: [
      "They are pouring you tea before you have sat down.",
      "They ask if you have eaten, and do not quite believe the answer.",
      "Their hands look for something to mend while you talk.",
      "They brighten when you admit you cannot manage alone.",
      "They straighten your collar without asking.",
      "A spare blanket is already folded by the door.",
      "They remember what you needed last time, and have it ready.",
      "They ask who looks after you.",
      "They hover at the edge of every task, waiting to be let in.",
      "\"Leave it with me\" comes easily, and often.",
      "They keep a list of other people's troubles, and consult it.",
      "Being thanked matters less to them than being asked again.",
      "They look lost in a room where everyone is fine.",
      "They press food into your hands as you leave.",
      "They ask what you will do when it gets cold.",
      "Their own cup has gone cold, untouched.",
      "They light up at the word \"help\".",
      "They find a reason to walk you home.",
      "They want to be the first one you think of when something breaks.",
      "They are happiest with someone else's coat over their arm.",
    ],
    fear: [
      "You hand them a gift, and they look almost frightened.",
      "They cannot let you pay; the coin is pushed back three times.",
      "A kindness done for them leaves them restless until it is returned.",
      "They keep asking what they can do for you in exchange.",
      "\"You owe me nothing\" is the one thing they cannot hear.",
      "They apologise for a favour they once accepted.",
      "A debt they have no means to repay keeps them awake.",
      "They flinch from the seat of honour.",
      "They would rather go hungry than be served first.",
      "Told to rest while others work, they cannot sit still.",
      "They count what others have done for them, and it frightens them.",
      "A rescue leaves them more shaken than the danger did.",
      "They change the subject when someone praises their own needs.",
      "They insist on carrying something, anything, on the way back.",
      "Being looked after makes their smile go tight.",
      "They ask, twice, whether you are sure they are not a burden.",
      "An unpaid kindness is written down somewhere, and reread.",
      "They cannot accept help without naming a price for themselves.",
      "They dread the day someone gives more than they can give back.",
      "They are uneasy until the scales tip back their way.",
    ],
    line: [
      "They say there's no room, and make up another bed.",
      "There are five stray dogs living in their yard.",
      "They never lock the door: \"Somebody may need to come in.\"",
      "They're late: somebody on the road needed help.",
      "\"Just for one night,\" they told a guest in autumn. He still lives here.",
      "Every beggar in town knows them by name.",
      "They've given their cloak to somebody, and they're cold.",
      "The thief who robbed them is eating in their kitchen.",
      "A child is crying outside, and they leave you to go to it.",
      "They always cook too much: \"Somebody may come.\"",
      "There are wounded enemies lying in their back room.",
      "\"That's it, I'm not helping anyone else.\" It's the second time this week.",
      "First they ask what you need, and only then what happened.",
      "Somebody coughs outside, and they stop listening to you.",
      "They say there's no food left, and give you their own.",
      "\"I know that he's lying. But he's hungry.\"",
      "A knock in the middle of the night, and they run to open the door.",
      "They scold a wounded man, and bandage him at the same time.",
      "Their friends beg them to rest, and they go out to a sick man.",
      "They begin to say \"no\", and what they say is \"come in\".",
    ],
    price: [
      "They add three things you did not ask for, and wave off your protest.",
      "\"Let me do it properly,\" they say, and the favour doubles.",
      "They will not hear of payment — only of your coming back.",
      "They ask what else you need, in a tone that will not take \"nothing\".",
      "They pack more than you can carry.",
      "\"You'll let me look in on you,\" they decide.",
      "The price is letting them fuss.",
      "They want your promise to send word when you arrive.",
      "They give, and give again, and you can feel the weight of it settle on you.",
      "They ask you to take the better room; refusing would hurt them.",
      "\"It's no trouble,\" they say, making it a great deal of trouble.",
      "They want to be told the next time, too.",
      "A second helping is not offered — it is served.",
      "They will do it, and then the thing after it, and you will owe for both.",
      "They ask who they should speak to on your behalf.",
      "They need you to accept more than is comfortable.",
      "\"Stay until you're well,\" they say; it is not a suggestion.",
      "They take the whole burden, and leave you holding the thanks.",
      "The door they open has a bed made up behind it.",
      "They ask only that you lean on them — and keep leaning.",
    ],
    key: [
      "You let your tiredness show, and they are on their feet.",
      "\"I don't know who else to ask\" opens every door they have.",
      "Your hurt becomes their task the moment you name it.",
      "They cannot watch you struggle with the clasp; they take it from you.",
      "A hint that you were let down, and they hurry to make it right.",
      "They soften at the first sign that you are alone in this.",
      "\"It would mean a great deal to me\" is an argument they cannot answer.",
      "A quiet \"I thought you would understand\" moves them at once.",
      "They say yes while still asking if you are all right.",
      "Need, plainly shown, is a call they always answer.",
      "They wince when you say you will manage somehow.",
      "Remind them someone is counting on them, and they cannot refuse.",
      "Your gratitude in advance makes them ashamed to disappoint.",
      "They reach for your hand before you have finished explaining.",
      "A child's need, or an old friend's, undoes every excuse they had.",
      "They give way the moment refusing would make them the one who walked past.",
      "Guilt sits on them quickly, and they move to be rid of it.",
      "You ask softly, and they ask what more they can do.",
      "They are easiest to move when you let them feel responsible.",
      "They cannot bear to be the reason you went without.",
    ],
    wall: [
      "You name a price, and their face closes.",
      "\"What's in it for you?\" offends them more than a curse.",
      "Coin laid on the table is looked at as if it were dirt.",
      "An offer of trade makes them stiff and formal.",
      "They give; they do not sell — and you have just called it selling.",
      "Your careful terms are heard as distrust.",
      "A contract pushed toward them is pushed gently back.",
      "They go quiet when you start listing advantages.",
      "\"It isn't about that,\" they say, and the warmth is gone.",
      "Bargaining makes them feel like a shop, and they shut it.",
      "A clever argument only proves you did not need them.",
      "They are hurt by the idea that kindness has a rate.",
      "Logic leaves them cold; they were waiting for you to ask.",
      "You weigh it out fairly, and they wonder what they did to deserve fairness.",
      "A repayment plan is the surest way to be shown the door, kindly.",
      "They hear \"deal\" and stop hearing the rest.",
      "Reasoning with them is like paying a friend for supper.",
      "They will not be bought into what they would have given.",
      "Proof that it profits them makes them want it less.",
      "They fold their hands in their lap when you speak of exchange.",
    ],
    audience: [
      "They give the same in an empty kitchen as in a full hall.",
      "Witnesses change nothing in their face.",
      "They do not look round to see who is watching.",
      "A crowd neither hurries nor slows their answer.",
      "They would help you just the same with no one to tell of it.",
      "Praise from the gallery embarrasses them a little, and that is all.",
      "In public or in private, the question they ask is the same: what do you need?",
      "They wave away the onlookers and get on with it.",
      "An audience is just more people who might be hungry.",
      "Their voice does not rise for the benches.",
      "They are as steady before the court as beside a sickbed.",
      "Being seen means nothing to them; being needed, everything.",
      "They forget the room is there.",
      "Applause finds them already busy with the next thing.",
      "They would rather the door were shut, but it makes no difference.",
      "No one watching, everyone watching: the same hands, the same care.",
      "They answer you, not the people behind you.",
      "A public plea gets what a private one would have.",
      "They do not perform their kindness, and do not hide it.",
      "The hall could empty mid-sentence and they would finish helping.",
    ],
    intent: [
      "They want to know what is wrong, and will not rest until they do.",
      "They want you fed before anything is decided.",
      "They are looking for the one in the room who needs them most.",
      "They want to be allowed to help.",
      "They want you to stay the night rather than take the road.",
      "They mean to find out who has been neglecting you.",
      "They want a promise that you will be careful.",
      "They are trying to give you something without it seeming like charity.",
      "They want someone they love kept out of this.",
      "They want to repay a kindness that has been weighing on them.",
      "They want to fix it themselves, before you ask anyone else.",
      "They want you to say you will come back.",
      "They're looking for a reason to see you more often.",
      "They want to hear that someone they tended is well.",
      "They want to take the hard part off your hands.",
      "They want no one to leave their house cold.",
      "They are afraid you will go without asking, and are stalling.",
      "They want to hear everything, even what you're ashamed to tell.",
      "They want to know you have somewhere to go after this.",
      "They want, very simply, to be of use to you tonight.",
    ],
  },
  dogmatic: {
    desire: [
      "They straighten the papers until every edge agrees.",
      "A rule quoted correctly earns their first nod.",
      "They ask under which article you are making your request.",
      "They are calmest while reciting.",
      "Things in their room stand in rows.",
      "They want to hear that it has always been done this way.",
      "A seal, properly placed, pleases them more than a gift.",
      "They ask for it in writing, and read the writing twice.",
      "They glow when someone else enforces the rule unprompted.",
      "An exception makes them reach for the book.",
      "They need the ritual finished before they can listen.",
      "They want a ruling, not an opinion.",
      "They ask who gave you the authority, and want a name.",
      "The bell rings the hour, and they check that it rang true.",
      "They are eased by any sentence that begins \"It is written\".",
      "They prefer a hard rule to a kind maybe.",
      "They correct the order of your words to match the formula.",
      "They want the world to hold still long enough to be measured.",
      "A confirmed precedent settles them like warm bread.",
      "They keep a list of what is permitted, and are happiest inside it.",
    ],
    fear: [
      "You ask \"are you sure?\", and their hand goes to the book.",
      "Two rules that disagree leave them unable to speak.",
      "They reread a line they have known for thirty years.",
      "A question with no precedent makes them pale.",
      "They ask you to repeat it, hoping it will sound different.",
      "\"It depends\" is said through their teeth.",
      "They cannot leave a doubt alone; it is picked at like a scab.",
      "An honest \"nobody knows\" unsettles them more than a lie.",
      "They check the lock, then check that they checked.",
      "A smudged word in the text is stared at for a long time.",
      "They grip the edge of the table when you say \"what if\".",
      "They ask a third authority, in case the first two erred.",
      "An exception proven true leaves them shaken for days.",
      "They hate the hour before a ruling more than any punishment.",
      "Their voice loses its footing on the word \"perhaps\".",
      "They cannot sleep on an unanswered question.",
      "A map with a blank space on it is turned face down.",
      "They ask what the rule is for a case the rule never imagined.",
      "Laughter at a certainty makes them look for the door.",
      "They need to be told which answer is the right one.",
    ],
    line: [
      "The gate shuts at nine. You're a minute late, and they won't open it.",
      "They were late, and fined themselves for it.",
      "\"I'd like to help. But it isn't allowed.\"",
      "They're hungry, and won't eat until sunset: it's a fast.",
      "They're missing their ship, and still won't jump the queue.",
      "\"Just this once,\" you ask. \"Not even once,\" they answer.",
      "They know this rule once killed a good man. They keep it all the same.",
      "The medicine is in a sealed chest. They won't break the seal.",
      "They won't go where it's forbidden, even when nobody's looking.",
      "They handed their own brother over to the court.",
      "Everybody pretends not to see you. They stop you.",
      "\"There are exceptions. Yours isn't one of them.\"",
      "They admit that the rule is bad, and keep it all the same.",
      "A small lie would comfort the widow. They won't tell it.",
      "Everyone takes the short way, though it's forbidden. They go round.",
      "\"Nobody will find out,\" you say. \"I will,\" they answer.",
      "Your paper lacks one signature, and they won't let you through.",
      "They put their hands over their ears: \"If I hear it, I'll have to report it.\"",
      "Prisoners aren't allowed blankets, so they give the man their own cloak.",
      "They find a coin in the street, and take it to the watch.",
    ],
    price: [
      "They slide the book toward you and wait for your hand on it.",
      "\"Swear it,\" they say, \"in the proper words.\"",
      "They will do it, once you are bound by the same rule.",
      "They ask whether you keep your oaths, and mean to find out.",
      "A candle is lit; there is a form for this.",
      "They want your word, witnessed and written.",
      "\"You will observe the law of this house,\" they say, as a condition.",
      "They name the vow, clause by clause, and watch you follow.",
      "They take no coin; they take a promise they can hold you to.",
      "They ask what you hold sacred, so they know what to bind you by.",
      "The price is a rule you must not break afterwards.",
      "They will remember the exact words you swore.",
      "\"Then you accept the penance if you fail,\" they add.",
      "They want you inside the order before they open its door.",
      "A register is opened to a clean line and turned toward you.",
      "They ask for no favour — only obedience to something larger.",
      "They hold out the pen like a blade.",
      "\"It must be done rightly, or not at all,\" they warn.",
      "They will hold you to the letter, and say so now.",
      "They want to hear you say the rule aloud, and agree to it.",
    ],
    key: [
      "You ask what if the rule is wrong, and for once they do not answer.",
      "A doubt planted firmly makes them reach for anyone who seems sure.",
      "Name a higher law, and they stand up straighter.",
      "They give way to a voice that leaves no room for doubt.",
      "Shaken, they grab the first certainty you offer.",
      "\"By whose authority do you refuse?\" lands like a hand on the shoulder.",
      "They obey a command given as if it could not be questioned.",
      "You show them the crack, then the wall beyond it, and they choose the wall.",
      "A stern \"this is required of you\" settles them.",
      "They cannot stand unsure for long; press, and they take your side to end it.",
      "Fear of error moves them faster than hope of reward.",
      "They yield to the one who speaks for something greater.",
      "A hard question, held without mercy, makes them look for a way to obey.",
      "\"Would your founders have turned us away?\" breaks the refusal.",
      "They follow firmness the way water follows a channel.",
      "An accusation of failing their own creed undoes them.",
      "They respect the one who dares to judge them.",
      "You do not argue; you rule — and they comply.",
      "Certainty in your voice is worth more than proof in your hand.",
      "Shown their duty by a harder hand, they are almost grateful.",
    ],
    wall: [
      "You reason with them, and they answer chapter and verse.",
      "Every argument of yours has a paragraph waiting for it.",
      "They have heard this objection; it was settled a century ago.",
      "Debate is their home ground, and they are tireless on it.",
      "A bribe is recorded as an offence, with your name.",
      "The cleverer your case, the more texts they bring out.",
      "They enjoy the argument, and concede nothing in it.",
      "\"That is addressed in the commentary,\" they say, already turning pages.",
      "An appeal to common sense is met with a definition of terms.",
      "They can out-wait any reasoning; the rule does not get tired.",
      "Your offer of exchange is called by its name: corruption.",
      "They correct your logic, kindly, and remain where they were.",
      "Proof of benefit means nothing against \"it is not permitted\".",
      "They grow more certain with each point you make.",
      "A loophole offered is a loophole closed, in writing.",
      "They treat persuasion as an exam, and you are failing it.",
      "Facts are filed under the rule they must not disturb.",
      "They quote the exception clause, and then the reason it does not apply.",
      "You bargain, and they recite the penalty for bargaining.",
      "An hour of argument leaves the door exactly as shut as before.",
    ],
    audience: [
      "With others present, the rule is read out in full.",
      "They glance at the acolytes before they refuse you.",
      "In the cloister they sighed over it; in the hall they do not bend.",
      "An exception cannot be made where it would be seen.",
      "They speak for the record the moment a witness appears.",
      "\"I must be seen to uphold it,\" they say, almost apologising.",
      "The stricter face goes on with the first listener.",
      "They ask you to come back after the evening office, alone.",
      "Before the congregation, every door is a wall.",
      "They would not be the one who bent it in front of the young.",
      "A crowd makes them an example, and they act like one.",
      "What might be mercy in private is scandal in public.",
      "They close the book with a snap when the others file in.",
      "In company they cite; alone, they sometimes listen.",
      "They lower their eyes to the text whenever someone watches them weigh it.",
      "A second pair of ears turns \"we shall see\" into \"it is forbidden\".",
      "They cannot give you a nod that the whole order would have to honour.",
      "They are hardest at the lectern and softest at the garden gate.",
      "Witnesses make them say the long form of no.",
      "The more robes in the room, the fewer words they will risk.",
    ],
    intent: [
      "They want to know which rule you mean to break.",
      "They want everything done by the rules, from beginning to end.",
      "They are looking for the error in your papers.",
      "They want you to admit the rule applies to you too.",
      "They want a clear answer by tonight: yes or no.",
      "They mean to refer it upward, to someone who can rule on it.",
      "They want a breach reported, and a name to report.",
      "They are testing whether you know the forms.",
      "They want the old order restored in some small matter.",
      "They want to hear you say you were wrong.",
      "They want no exception made today, on principle.",
      "They are waiting for the proper hour to answer.",
      "They want a doubt of their own put to rest.",
      "They want you gone before you raise a question they cannot answer.",
      "They mean to make you swear to something.",
      "They want the matter written down, sealed, and closed.",
      "They're deciding what they have in front of them: repentance or heresy.",
      "They want proof that someone above them approves.",
      "They want to correct you, for your own good.",
      "They want the world to make sense again by morning.",
    ],
  },
  hermit: {
    desire: [
      "They ask a question back, and listen to the answer with their whole body.",
      "A riddle left unfinished holds them at the table.",
      "They turn the strange coin over and over, and forget you are there.",
      "Their eyes go to the book under your arm before they go to you.",
      "They want to know how it works, not what it is worth.",
      "They come one step closer when you say \"I don't understand it either\".",
      "They keep the door on the chain, and keep asking through it.",
      "They would trade a week of company for one true answer.",
      "They ask what you saw, exactly, and in what order.",
      "A map with an unmarked road makes them reach for a pen.",
      "They listen from the next room rather than not listen at all.",
      "They copy down a word of yours they did not know.",
      "They want to understand you without being asked anything in return.",
      "The half-open notebook is angled so that you cannot read it.",
      "They brighten at a problem and dim at a greeting.",
      "They ask who taught you that, and whether that one still lives.",
      "They watch the mechanism, never the face above it.",
      "They want the missing page more than anything in your purse.",
      "They will sit in silence for an hour beside someone who is working something out.",
      "They long to know, and to stay unseen while knowing.",
    ],
    fear: [
      "You guess something true about them, and they step back.",
      "They answer a personal question with a question about the weather.",
      "A stranger who knows their name makes them check the window.",
      "They cover the page with a hand when you lean over it.",
      "\"I know what you are\" turns them grey.",
      "They cannot bear to be watched while they think.",
      "They ask how you found the house, and do not like the answer.",
      "A question they cannot answer sends them to the shelves, shaking.",
      "They keep the lamp behind them, so their face is in shadow.",
      "They flinch from a hand held out to shake.",
      "Being read aloud — their habits, their past — empties them of words.",
      "They hate a mirror in a room where others are.",
      "They ask what you intend to do with what you know.",
      "A secret of theirs spoken lightly closes the shutters.",
      "They would rather be thought mad than be understood.",
      "Not knowing what you know is the thing they cannot sit with.",
      "They burn the draft rather than let it be seen unfinished.",
      "Your steady look makes them count the steps to the door.",
      "They go silent when the talk turns to them.",
      "They dread a visitor who asks nothing and notices everything.",
    ],
    line: [
      "\"And you?\" somebody asks them, and they go to put wood on the fire.",
      "They'll talk about the valley for hours, and about themselves not at all.",
      "You ask what they feel, and they tell you about people in general.",
      "With others there they talk about the weather. Alone, about what matters.",
      "They've written a book, and left their name off it.",
      "Everybody turns to them, and they leave the room.",
      "\"It happened to a friend of mine.\" They have no friends.",
      "They ask you about yourself. You ask back, and they change the subject.",
      "You ask about their childhood, and they name a year and a town. That's all.",
      "They let slip that they like plums, and blush.",
      "Everybody's looking at them, and they look at the table.",
      "Somebody drinks to their health, and they go off to the kitchen.",
      "In the middle of their book about beetles there's one line: \"I'm lonely.\"",
      "One portrait hangs with its face to the wall: \"I'd rather not say.\"",
      "You thank them in front of everyone, and they turn away.",
      "\"You've told it well. Only leave me out of it.\"",
      "\"It's not important,\" they say, as soon as it's about them.",
      "They ask the others to leave, and only then say: \"Ask.\"",
      "Their servant knows that they were once married. He's been told to keep quiet.",
      "They don't celebrate their birthday, and ask you to tell nobody the date.",
    ],
    price: [
      "\"Tell me something true about yourself first,\" they say.",
      "They push the coin back and ask a question instead.",
      "They want an answer no one else has been given.",
      "\"A truth for a truth,\" they murmur, and wait.",
      "They ask what you have never told anyone, and do not blink.",
      "They will open the book if you open yourself a little.",
      "The price is one real thing, said without ornament.",
      "They can tell a made-up confession, and it costs you the door.",
      "They ask why you really came.",
      "They want to know what frightens you; it is the only coin they keep.",
      "They trade knowledge only for knowledge.",
      "\"I have answered you,\" they say. \"Now you.\"",
      "They ask for the part of the story you left out.",
      "They offer nothing until you have given up something that was hard to say.",
      "They want your reasoning, not your thanks.",
      "A secret is weighed in their hands like a stone, and found sufficient.",
      "They ask one question, and the favour depends on how honestly you answer.",
      "They would rather have your doubt than your flattery.",
      "\"What do you know that I do not?\" is their whole negotiation.",
      "They take no payment that could be counted.",
    ],
    key: [
      "A well-made question, and the chain comes off the door.",
      "You bring a puzzle, and they forget to be wary.",
      "They answer precisely what was precisely asked.",
      "An honest \"I worked out this much\" earns the rest from them.",
      "They warm to a mind at work the way others warm to a fire.",
      "Show them the flaw in your own reasoning, and they help you mend it.",
      "One exact question gets more than an hour of charm.",
      "They respect whoever has done the reading.",
      "A thing they do not know, offered freely, is a key in the lock.",
      "They lean over the diagram beside you, shoulder almost touching.",
      "Asked \"why\", carefully, they talk for the first time.",
      "They trust evidence, and whoever brings it quietly.",
      "You trade a fact for a fact, and they keep the bargain to the letter.",
      "A clever objection delights them.",
      "They open the locked cabinet for the one who asked the right thing.",
      "Reasoned with, they reason back — and end up agreeing.",
      "They say yes to what makes sense, without needing to like you.",
      "A problem shared is the only company they seek.",
      "They give the answer, then a better one, then the book.",
      "You ask to learn, not to take, and the door stays open.",
    ],
    wall: [
      "You raise your voice, and the door closes without a word.",
      "A threat gets no answer at all, only the sound of a bolt.",
      "Pressed, they simply stop being in the room.",
      "They do not argue with shouting; they leave it alone in the hall.",
      "A scene made before others sends them out the back.",
      "The harder you knock, the quieter the house.",
      "They answer a demand with a long, flat look and nothing else.",
      "Shame does not work on someone who has already left.",
      "They blow out the lamp rather than be bullied in its light.",
      "An ultimatum is met with silence that outlasts you.",
      "They shrink from force, and then they are simply gone.",
      "Your anger is noted, like weather, and waited out.",
      "They close the book on your hand, gently, and turn away.",
      "Push, and you are talking to a shut door.",
      "A crowd brought to persuade them finds an empty room.",
      "They would lose the argument sooner than stay for it.",
      "Loud words reach them the way rain reaches a cellar.",
      "They become very polite, which is how they say goodbye.",
      "Cornered, they answer nothing, to anyone, for days.",
      "Force opens every door in the house except the one that matters.",
    ],
    audience: [
      "A second visitor arrives, and their answers shrink to a word.",
      "They speak only when the others have gone.",
      "In a crowd they stand by the wall and say nothing useful.",
      "They ask whether you came alone.",
      "Watched, they lose the thread; alone with you, they find it.",
      "A full room makes them reach for their coat.",
      "They will not be asked anything before strangers.",
      "They wait on the stair until the hall has cleared.",
      "They answer the letter and refuse the audience.",
      "Every extra listener costs you a sentence.",
      "They meet at odd hours, in the reading room, by one candle.",
      "A public question is met with a private frown.",
      "They close up like a book when the door opens.",
      "They cannot think with eyes on them.",
      "They nod to end the talk the moment someone joins it.",
      "In company they agree to nothing and remember everything.",
      "They would tell you in a whisper what they will deny in a hall.",
      "Witnesses turn their knowledge into shrugs.",
      "They choose the back table, and still find it too exposed.",
      "The fewer the faces, the longer their answers.",
    ],
    intent: [
      "They want to know what you know, and how you came by it.",
      "They want to be left alone, once this one question is settled.",
      "They are deciding whether you are worth an answer.",
      "They want a look at what you carry.",
      "They want to hear the problem, not the plea.",
      "They mean to learn who sent you to their door.",
      "They want the missing piece of something they have been working on.",
      "They are testing whether you ask good questions.",
      "They want this kept between the two of you.",
      "They want you to look at the book, not at them.",
      "They want to finish a thought you interrupted.",
      "They are waiting to see if you will go away by yourself.",
      "They want one honest thing from you before they give anything.",
      "They want to check your story against what they already know.",
      "They want no one to learn that you were here.",
      "They are curious, against their better judgement.",
      "They want the talk to be shorter and your answer more exact.",
      "They want to know what the others outside are saying about them.",
      "They want proof before they want anything else.",
      "They want to understand why it matters to you.",
    ],
  },
  broker: {
    desire: [
      "They weigh your purse with a glance before they weigh your words.",
      "A signed contract is smoothed flat with something like tenderness.",
      "They ask what you have, before asking what you want.",
      "Their abacus is never out of reach.",
      "They brighten at the words \"in exchange\".",
      "A deal closed leaves them calmer than a meal.",
      "They ask the going rate for things that are not for sale.",
      "They keep every receipt, and know where each one is.",
      "They prefer a small sure profit to a large promise.",
      "They want the terms said twice, the second time slower.",
      "A handshake is not finished until something has changed hands.",
      "Their eyes follow the ring on your finger, not your face.",
      "They ask who else is bidding.",
      "They are happiest when both columns of the page agree.",
      "They speak of a good bargain the way others speak of a good hunt.",
      "They want it settled, stamped, and put away in the box.",
      "They test the coin with a thumbnail, from habit.",
      "A profit shared fairly earns their rare smile.",
      "They would rather close a hard deal than win an easy gift.",
      "They are looking, always, for terms that leave them a little ahead.",
    ],
    fear: [
      "A debt mentioned and not settled makes them reach for the ledger.",
      "They cannot leave the table with a number still open.",
      "\"We'll sort it out later\" tightens their mouth.",
      "An old account, unpaid, is the page they keep turning back to.",
      "They flinch from a gift with no price on it.",
      "They ask, again, when exactly you intend to pay.",
      "Owing someone keeps them awake; being owed keeps them counting.",
      "A favour they cannot repay in kind sits on them like a stone.",
      "They check the sum a third time when the room goes quiet.",
      "A partner who vanishes mid-deal is the story they will not tell.",
      "They hate a promise with no date.",
      "\"Call it even\" from the wrong mouth makes them go pale.",
      "They cannot stand a line in the book with no line under it.",
      "An heir with a claim is the knock they dread.",
      "They count the coins back to you, to be sure none stays that should not.",
      "They ask whether the dead man's debts died with him.",
      "Loose ends are the only thing they cannot sell.",
      "They keep a small locked book that nobody sees, and it weighs on them.",
      "A reckoning postponed is worse to them than a loss.",
      "They would pay double to have it finished today.",
    ],
    line: [
      "\"A present?\" they ask, as if they'd never heard the word.",
      "You drink a glass of water, and they add it to your bill.",
      "\"The first piece of advice is free. The second costs a silver.\"",
      "They give a beggar a coin, and tell him to sweep the doorstep.",
      "\"For you? For nothing. Well, almost nothing.\"",
      "Even their own brother has to pay.",
      "They show you the way, and hold out a hand for a coin.",
      "You ask a favour, and hear: \"And what's in it for me?\"",
      "They won't let go of the goods until the money's on the table.",
      "\"Keep the change,\" you say, and they look uneasy: \"What do you want for it?\"",
      "They let you taste a crumb of cheese: \"The rest is for sale.\"",
      "They sell even yesterday's bread, at half price.",
      "\"I know his name. What will you give me for it?\"",
      "They help you up, and remind you that you owe them for it.",
      "You ask them the time, and hear: \"And what's it worth to you?\"",
      "A passer-by helps them lift a crate. They pay him at once, so as not to owe him.",
      "\"It's on the house,\" they say, and the cook can't believe his ears.",
      "They enter alms in their ledger as a loss.",
      "\"You'll get half,\" they say. \"If you carry the crates.\"",
      "They lend you a lantern, and ask for a deposit.",
    ],
    price: [
      "They tap the table where the payment should go.",
      "\"Something real,\" they say. \"Now, not later.\"",
      "They open a hand, palm up, and say nothing else.",
      "They ask what you are carrying that is worth the asking.",
      "Promises are waved away; the scales are brought out.",
      "They name a figure without blinking, and wait.",
      "\"I don't deal in thanks,\" they say, quite kindly.",
      "They look at your sword, your ring, your horse, in that order.",
      "They want it on the table before they move.",
      "The price is fair, and it is due this minute.",
      "They ask what it is worth to you, and hold you to the answer.",
      "They push the ledger round and point at an empty line.",
      "Credit is refused with a small shake of the head.",
      "They weigh what you offer, and tell you what is still missing.",
      "\"Value for value,\" they say, and the meeting has a shape.",
      "They would take goods, service, or a name — but something, today.",
      "They count it twice in front of you, so no one can say otherwise.",
      "A tale of future gain gets you nothing; a coin on the wood gets you heard.",
      "They ask for half now, and are surprised you ask about the other half.",
      "They write the sum on a slate and turn it toward you.",
    ],
    key: [
      "You make an offer with a number in it, and they sit down.",
      "\"Here is what you gain\" gets you their full attention.",
      "A fair trade, plainly stated, is agreed almost before you finish.",
      "They respect anyone who has done the sums.",
      "Show them the profit, and the objections fall away.",
      "They lean in when you say \"terms\".",
      "A counter-offer delights them; it means you are serious.",
      "Make yes the profitable answer, and yes is what you get.",
      "They trust a contract more than a face, and say so.",
      "You offer to share the risk, and they offer to share the gain.",
      "An argument that balances gets a nod and a pen.",
      "They thaw the moment the talk becomes a negotiation.",
      "Ask them to name a price, and you have already half won.",
      "They follow good reasoning the way a ledger follows a sum.",
      "A clause that protects them makes them generous with the rest.",
      "They say \"done\" quickly when the numbers are honest.",
      "You point out what they stand to lose by refusing, and they recalculate.",
      "A straight deal relaxes them more than any kindness.",
      "They offer their hand as soon as both sides come out ahead.",
      "Proof and a fair price: that is the whole of the way in.",
    ],
    wall: [
      "You speak of friendship, and they ask what it pays.",
      "A plea is listened to politely and entered nowhere.",
      "Tears are noted as a cost of doing business — yours.",
      "\"For old times' sake\" gets a dry smile and no discount.",
      "They wait for the feeling to pass so the talk can begin.",
      "Your charm is appraised, and found to have no resale value.",
      "They do not dislike your sorrow; they just cannot bank it.",
      "An appeal to their heart is met with a glance at the clock.",
      "Flattery is taken as an attempt to lower the price.",
      "They hand you a handkerchief and repeat the figure.",
      "Guilt slides off them like rain off oilcloth.",
      "Sentiment makes them cautious: someone is trying to pay in air.",
      "You ask them to care, and they ask you to be specific.",
      "A sad story raises nothing but an eyebrow.",
      "They have a rule against deals made with wet eyes.",
      "Warmth is welcome, they say, after the signing.",
      "The more you feel at them, the more they talk about delivery dates.",
      "Your gratitude is thanked, and not accepted as payment.",
      "They are deaf to \"please\" and attentive to \"in return\".",
      "Love, loyalty, pity: none of it appears in their columns.",
    ],
    audience: [
      "They say \"not here\" and nod toward the back room.",
      "With customers in the shop, every price is the full price.",
      "They shut the ledger when a third person walks in.",
      "A deal overheard is a deal undercut; they will not risk it.",
      "In public they quote the board; in private they quote you.",
      "They lower their voice until you have to lean in.",
      "Before witnesses they give nothing away, least of all a discount.",
      "They draw the curtain before they open the strongbox.",
      "An audience makes them formal, slow, and expensive.",
      "They ask you to come after closing.",
      "Others watching, they treat you like any stranger at the counter.",
      "What they would concede across a table, they refuse across a market.",
      "They glance at the competitor by the door and say nothing useful.",
      "Terms are whispered, or not offered.",
      "A crowd is a room full of people who will want the same price.",
      "They never count money where it can be counted by others.",
      "With an eye on them, their \"no\" comes easily and their \"yes\" not at all.",
      "They write the real number on a scrap and fold it twice.",
      "They keep one voice for the floor and another for the office.",
      "Witnesses, to them, are just more parties to the contract.",
    ],
    intent: [
      "They want to know what you can pay, before what you want.",
      "They want this deal closed before the market does.",
      "They are working out who else would pay for what you just told them.",
      "They want an old account settled, and think you can help.",
      "They want better terms than the last ones.",
      "They mean to find out how badly you need it.",
      "They want your custom, regularly, at their door.",
      "They are pricing you while you speak.",
      "They want something off their shelves that has sat too long.",
      "They want to hear a number from you first.",
      "They want a rival's supplier, and wonder if you know the name.",
      "They want it in writing before the candle burns down.",
      "They are deciding whether you are a customer or a cost.",
      "They want a debt collected without their name on it.",
      "They want to sell you more than you came for.",
      "They want to know who vouches for you.",
      "They want the risk on your side of the table.",
      "They want to settle everything by tonight.",
      "They want proof the goods exist.",
      "They want a partner for something larger, and are sounding you out.",
    ],
  },
};
// </READ_HINTS>

// <DOSSIER_TABLES>
/**
 * DOSSIER_TABLES — the dice beside every field of an NPC's dossier (the user,
 * 2026-12-28: «мені треба багато випадкових для страху, бажання, манер,
 * адженди, лінії. для всього. Мінімум по 50 штук для усіх»). For each field:
 * `any` — fifty or more that fit anyone, whatever their nature — and ten of
 * each nature's own. An entry is [what's true, how it shows from outside]: the
 * GM plays the second at once and keeps the first until somebody finds it out.
 * A Manner (`mask`) is all outside — a single line. No line names a nature.
 * English lines are the keys (i18n-uk.js). Written for the module; the shape —
 * a secret always with its sign, a want with somebody else in it — comes from
 * DM advice and random tables (README, “Thanks”).
 */
const DOSSIER_TABLES = {
  mask: {
    any: [
      "Says the most important things in a whisper",
      "Speaks slowly, choosing every word",
      "Talks fast, and falls silent when interrupted",
      "Hums under their breath between answers",
      "Clears their throat before every lie",
      "Laughs a little later than everyone else",
      "Reads every sign and every letter aloud",
      "Speaks so quietly that everyone has to lean in",
      "Counts off their arguments on their fingers",
      "Rolls a coin between their fingers, and drops it when surprised",
      "Cracks their knuckles before saying something unpleasant",
      "Rubs an old scar when thinking",
      "Can't sit still: gets up, walks about, sits down again",
      "Points at people with whatever's in their hand: a spoon, a pipe",
      "Touches the doorframe whenever they go through a door",
      "Keeps smoothing the tablecloth",
      "Keeps one hand under the table",
      "Shrugs before every answer, even when they know",
      "Looks over your head, not into your eyes",
      "Keeps glancing at the door",
      "Shuts their eyes when listening",
      "Raises an eyebrow instead of answering",
      "Smiles, but their eyes stay cold",
      "Looks you in the eye a little longer than is comfortable",
      "Peels an apple while you talk",
      "Wipes their spectacles when they need time to think",
      "Chews a straw",
      "Eats all through the talk, and offers you nothing",
      "Writes down everything you say",
      "Knocks out their pipe before saying \"no\"",
      "Interrupts everyone, and gets angry when interrupted",
      "Whittles a stick while talking",
      "Keeps a jackdaw on their shoulder, and asks its advice",
      "Answers a question with a question",
      "Repeats your last words before answering",
      "Rarely finishes a sentence: expects you to guess the rest",
      "Gets your name wrong every time",
      "Calls people by their trade: \"smith\", \"healer\"",
      "Has a proverb for everything, and makes most of them up",
      "Says \"we\" instead of \"I\", and doesn't explain who \"we\" are",
      "Speaks of a dead friend as if he were alive",
      "Swears, and at once begs the gods' pardon",
      "Thinks aloud, and argues with themselves",
      "Compares everything to the sea",
      "Leaves without saying goodbye, sometimes in mid-sentence",
      "Always sits facing the door",
      "Stands too close when talking",
      "Spits over their shoulder for luck before agreeing to anything",
      "Feeds every stray cat and dog",
      "Straightens whatever is crooked: pictures, spoons, your collar",
      "Is always cold: wrapped in a shawl, hands to the fire",
      "Shakes your hand for a long time, and doesn't let go",
    ],
    tyrant: [
      "Keeps you standing until they've finished writing a letter",
      "Thanks you as if they were doing you a favour",
      "Doesn't ask, but orders: \"Sit.\" \"Speak.\"",
      "Speaks for their whole house: \"Our house doesn't forget that\"",
      "Never raises their voice: raises a finger, and everyone goes quiet",
      "Finishes your sentences for you, always their own way",
      "Walks ahead, and doesn't look to see if you follow",
      "Answers for everyone in the room",
      "Won't begin until it's completely quiet",
      "Praises you like a good horse: \"Fine breeding.\"",
    ],
    machiavellian: [
      "Agrees with everyone, and then does as they like",
      "Pours for everyone, and drinks last",
      "Asks after your family, and knows everyone's name",
      "Falls silent, and waits for you to say too much",
      "Says \"people say\", never \"I know\"",
      "Sits where they can see everyone in the room",
      "Praises your enemies, and watches how you take it",
      "Remembers your words exactly, and quotes them back to you",
      "Smiles at every question, and answers half of it",
      "Jokes about themselves before anyone else can",
    ],
    duelist: [
      "Looks you over like an opponent before a fight",
      "Stands as if a fight were about to begin",
      "Makes a contest of everything: who's stronger, who eats more",
      "Salutes with a cup as if it were a sword",
      "Is glad of an insult: at last, a reason to fight",
      "Waves their hands when talking, as if parrying blows",
      "Calls only those they respect \"friend\"",
      "Throws you things instead of handing them over",
      "Talks about their defeats more gladly than their victories",
      "Breaks off in mid-word at the sound of steel",
    ],
    martyr: [
      "Sighs heavily before getting up",
      "Says \"don't worry about me\", though nobody does",
      "Holds something heavy, and won't put it down even to talk",
      "Takes the worst for themselves: the chipped cup, the wobbly chair",
      "Begins with the words \"I'm not complaining, but…\"",
      "Winces with pain, and waits for you to ask",
      "Reminds you of a favour, and adds: \"It was nothing\"",
      "Apologises for everything: the soup, the weather, the stairs",
      "Works all through the talk: mends, scrubs, folds",
      "Tells you something sad, and says nothing until you pity them",
    ],
    exalted: [
      "Comes into a room as if onto a stage",
      "Always stands where the light is best",
      "Repeats the nice things others have said about them",
      "Laughs loudly, so that everyone looks round",
      "Touches your arm when you praise them",
      "Looks at themselves in spoons, windows and shields",
      "Gives out autographs nobody asked for",
      "Brings every talk back to themselves",
      "Asks you to repeat a compliment: \"What was that?\"",
      "Leaves when the feast is at its best, so as to be missed",
    ],
    caretaker: [
      "Scolds you, and does up your collar meanwhile",
      "Gives you something to eat instead of saying hello",
      "Says \"we\" about your troubles: \"How shall we sort this out?\"",
      "Listens, nods and sighs along with you",
      "Sews up your torn sleeve while you're talking",
      "Worries aloud about everything: the road, the weather, your boots",
      "Remembers what each of you likes to eat",
      "Finds everyone something small to do",
      "Feels your forehead: \"No fever?\"",
      "Packs you food for the road, even if you're only crossing the street",
    ],
    dogmatic: [
      "Quotes the holy book, and gives the page",
      "Stands very straight, and asks you not to slouch",
      "Corrects one word of yours, and lets you go on",
      "Touches the holy sign before every answer",
      "Does everything in the same order: gloves, book, chair",
      "Says \"it is written\" instead of \"I think\"",
      "Knows the sins by number: \"That's the fourth\"",
      "Doesn't understand jokes: \"Was that a joke?\"",
      "Lays everything on the table perfectly straight",
      "Finishes their prayer first, and only then greets you",
    ],
    hermit: [
      "Answers the question you asked five minutes ago",
      "Looks out of the window when talking, not at you",
      "Thinks for a long time, and then says one word",
      "Steps back when you come closer",
      "Names every plant and bird along the way",
      "Starts in the middle, as if you could read their thoughts",
      "Talks to you through a half-open door",
      "Asks very little, but always about what matters",
      "Forgets you're there, and jumps when you speak",
      "Writes the answer down instead of saying it",
    ],
    broker: [
      "Holds out a hand after every offer: \"Agreed?\"",
      "Weighs everything in their hand: coins, apples, your dagger",
      "Names a price, and falls silent",
      "Does sums under their breath",
      "Asks about everything: \"And how much does that cost?\"",
      "Turns everything over, looking for a flaw",
      "Gets more polite the more money is at stake",
      "Writes a sum on a scrap of paper, and pushes it over to you",
      "Hurries you along: \"Time is money\"",
      "Thanks you for your custom, even at a funeral",
    ],
  },
  intent: {
    any: [
      ["For the party to carry a sealed letter out of the city, no questions asked", "\"It's only a letter. Good pay. Just don't open it.\""],
      ["To get the party out of the house before another guest arrives", "They look out of the window and ask when you're leaving."],
      ["To keep the party talking until their own people arrive", "They ask one question after another, and don't listen to the answers."],
      ["To find out which road the party will take", "They recommend a road: \"And when exactly will you be on it?\""],
      ["To hire the party cheaply and keep quiet about the danger", "They say a lot about the pay. About the danger, only if you ask."],
      ["To get a good look at one thing the party is carrying", "They keep glancing at your bag: \"And what's that you've got there?\""],
      ["For the party to put in a good word for them with the lord", "They ask how well the lord knows you, and whether he listens to you."],
      ["To accuse the party of theft", "They count the silver in front of you: \"There's a spoon missing.\""],
      ["To hear an honest opinion from strangers who'll be gone tomorrow", "\"You're off in the morning? Good. Then tell me honestly…\""],
      ["To warn the party of danger so that nobody notices", "They say one thing, and with their eyes show you another: the door, the guard."],
      ["To send the party into the ruins so as not to risk their own people", "\"The map's excellent. No, my people won't be going with you.\""],
      ["To find out whether the party works for their rival", "They mention their rival's name and watch your face."],
      ["To get a wounded friend out the back way while the party is here", "They block the door with their body and talk louder than they need to."],
      ["To buy the party's find for next to nothing, before it learns the value", "\"That old thing? I could give you five coins for it.\" The voice shakes."],
      ["For the party to be their alibi for tonight", "They ask the time twice, loudly: \"Remember, I was here.\""],
      ["To get one name out of the party", "They get the name wrong on purpose, and wait for you to correct it."],
      ["For the party to take them along, at least as far as the border", "They mention, for the second time, how well they cook."],
      ["For the party to give up this business", "\"Some things are best left alone,\" they say, kindly, for the third time."],
      ["To see how their guards cope with the party", "While you talk, they watch their guards, not you."],
      ["To palm off a cursed ring on somebody", "\"It's a present. Take it. No, I won't say why.\""],
      ["To learn whether their son is alive in the war", "They ask for news of the war, and then about one regiment: the Ninth."],
      ["To win a bet they've made about the party", "They ask you something odd, and after your answer somebody hands them a coin."],
      ["For one person to see them with the party and be jealous", "They laugh at everything you say, and look past your shoulder."],
      ["For the party to help hide a body", "\"Have you a strong back? And strong nerves?\""],
      ["To win over one of the party, without the rest", "They talk to one of you, and answer the others in a word."],
      ["To draw the party into a robbery by calling it a rescue", "They talk about a prisoner, and keep coming back to the treasury."],
      ["For the party to get medicine through the quarantine", "They ask which of you has already had the fever."],
      ["For the party to look for a missing boy without the watch knowing", "\"Only don't tell the watch,\" they ask, first of all."],
      ["To find out whether the party can keep a secret", "They tell you a small secret, and later ask who else knows it."],
      ["For the party to tell everyone their version of what happened", "\"That's how it was. And that's how you'll tell it, all right?\""],
      ["To keep the party here for one more day", "There's always a reason: the bridge is out, the horses are tired, it's late."],
      ["For a mage to look at one thing of theirs in secret", "They ask which of you knows about magic, and lower their voice."],
      ["To repay the party for an old kindness", "\"Supper's been paid for,\" they say, and won't explain why."],
      ["For the party to lose on purpose", "\"Nobody will get hurt. You'd only have to slip.\""],
      ["To surrender to the party and not to the watch", "They put their weapon on the table themselves: \"Better you than them.\""],
      ["For the party to sign a paper without reading it", "They hurry you: \"It's a formality. Sign here.\""],
      ["To find out how much the party already knows", "\"And what have you heard?\" What they know themselves, they don't say."],
      ["To hide stolen goods in the party's cart", "They offer to load your cart themselves, for nothing."],
      ["For the party to guard a door tonight and not look behind it", "\"Just stand there till morning. And don't ask what's behind it.\""],
      ["For the party to refuse, so that they can say they asked", "They ask unwillingly, and cheer up when you say no."],
      ["To find out who's paying the party", "\"Good boots you've got. Who's paying?\""],
      ["To make up for an old wrong to one of the party, without owning up", "They're too generous to one of you, and never look that one in the eye."],
      ["For the party to escort a coffin that's really full of weapons", "\"Don't stop on the way. And whatever happens, don't open the coffin.\""],
      ["For somebody to talk them out of what they're planning", "They tell you their plan and ask: \"It's stupid, isn't it?\""],
      ["To split the party up for an hour", "They find something for each of you to do, all in different places."],
      ["For everyone to see the party leave by the north gate", "They praise the north gate, and offer to walk you there."],
      ["To borrow a weapon from the party for one night", "\"Is it heavy? And could I have it till morning?\" they ask about your weapon."],
      ["For the party to tell no one that they're here", "\"If anyone asks, we've never met.\""],
      ["For the party to get somebody out of the city unnoticed", "\"How many people would fit in your cart? And under the hay?\""],
      ["To find out whether the party steals", "They leave an open purse on the table, and go out."],
      ["Just not to sit alone tonight", "\"One more? It's on me.\""],
    ],
    tyrant: [
      ["For the party to bow to them in front of everyone", "They say nothing, and wait for you to work out that you should bow."],
      ["To humiliate the party, so that others are afraid", "They talk to you, but loudly, so that everyone hears."],
      ["To find out which of their servants sent for the party", "\"And who was it who wrote to you?\" And they look at the servants."],
      ["For the party to put down a mutiny quietly", "\"There's a misunderstanding in the barracks. By morning there mustn't be.\""],
      ["To take the party into their service", "They show you cloaks with their coat of arms: \"These are yours now.\""],
      ["To take the credit for what the party did", "\"Our victory,\" they say, and wait to see if you'll object."],
      ["For the party to say that they decided rightly", "They ask what you think, and frown at the first \"but\"."],
      ["For the party to bring back a runaway soldier alive", "\"Alive. The rest doesn't concern me.\""],
      ["To make the party swear loyalty to them", "They put a book on the table: \"Your hand here. Repeat after me.\""],
      ["To find out what the neighbouring lord says about them", "They ask about the neighbour's harvest, his health, and then: \"Does he speak of me?\""],
    ],
    machiavellian: [
      ["For the party to do as they want and think it was its own idea", "\"How clever! It would never have occurred to me.\""],
      ["To spread a rumour through the party", "\"Only don't tell anyone!\" they say, to the most talkative of you."],
      ["To find out which of the party is easiest to talk round", "They ask each of you the same question, one by one."],
      ["To frighten someone with an armed party", "\"Come with me to one meeting. Armed. You needn't say anything.\""],
      ["For the party to owe them a favour", "They help you without being asked, and remind you of it later."],
      ["To try out on the party a lie they're going to tell at court", "They tell you a story and ask: \"Do you believe it? What sounds wrong?\""],
      ["To set the party on a rival and have nothing to do with it", "They tell you how wicked their rival is, and add: \"I'll be away on Thursday.\""],
      ["To swap something the party carries for a copy", "\"May I see it? By the window, the light's better.\""],
      ["For the party to accuse someone instead of them", "They lay out all the evidence, but don't name the culprit: \"Draw your own conclusions.\""],
      ["To find out what the party would never do", "They tell you about someone's hard choice, and ask what yours would be."],
    ],
    duelist: [
      ["To cross swords with one of the party today", "They look one of you over: \"You. Shall we step outside?\""],
      ["To find a second for tomorrow's duel", "\"You don't faint at blood? Good. What are you doing tomorrow at dawn?\""],
      ["To hear all about the party's best fight", "\"And the third blow? Show me. Slowly.\""],
      ["For the party to introduce them to the champion", "They ask how you'll introduce them, and suggest the words."],
      ["For the party to keep out of their fight", "\"This one's mine. Nobody helps me.\""],
      ["For the party to be witnesses at their duel", "They ask whether you get up early. \"At dawn, by the mill.\""],
      ["For the party to take a dead enemy's sword to his family", "They hand you a sword wrapped in linen: \"He fought well. Tell them so.\""],
      ["To find out whether they'll face one of the party at the tournament", "They ask which of you is entering the tournament: \"I hope it's somebody strong!\""],
      ["For the party to talk them into one last fight", "\"I've given all that up,\" they say, and can't take their eyes off your weapon."],
      ["For the party to deliver their challenge to a duel", "They give you a letter: \"Read it out in the square. Loudly.\""],
    ],
    martyr: [
      ["To be made to help, so that they're the victim again", "\"Well, if I must…\" they sigh, though you haven't asked for anything."],
      ["To make the party sorry for them before talking business", "First they show you the damage: \"And this is where the roof fell in.\""],
      ["To give the party their own bed, and have everyone notice", "\"No, no, I'll sleep on the floor. I'm used to it.\""],
      ["To take someone else's blame in front of the party", "\"It's all because of me,\" they say, and wait for you to object."],
      ["To go with the party to the most dangerous place there is", "\"I'm coming with you. Never mind me, I'll manage somehow.\""],
      ["For the party to tell their family how hard things are here", "\"Tell them I'm well. Only say it sadly.\""],
      ["To be persuaded at length to accept help", "\"No, no need,\" they say, and wait for you to offer again."],
      ["To keep the party for one more story about their troubles", "You're at the door, and they begin: \"And then there was that winter…\""],
      ["For the party to shame the people who don't help them", "They tell you how little the others do: \"I'm not complaining.\""],
      ["For the party to see that they work late into the night", "Late at night something crashes in the kitchen: \"Oh, did I wake you?\""],
    ],
    exalted: [
      ["For the party to recognise them without being told", "\"Don't I look familiar?\" And they turn their better side to you."],
      ["To lure the party to their show tonight", "They give you invitations: \"Front row. You'll come, won't you?\""],
      ["For the party to talk about them in the capital", "\"You're going to the capital? Be sure to tell them about me.\""],
      ["To hear the good things people say about them", "\"And what else do they say of me?\" About the bad they don't ask."],
      ["To be rescued by the party, beautifully and in public", "\"Suppose somebody attacked me in the square. Would you come running?\""],
      ["To outshine the party at its own feast", "They arrive last, and cross the whole hall so that everyone looks round."],
      ["For the party to get back something embarrassing from their past", "\"It's only some early poems. But I need them back. At any price.\""],
      ["To hear that their old troupe is failing without them", "\"And how's the old troupe? Badly?\" they ask, hopefully."],
      ["To make one of the party fall in love with them", "They remember only one of your names, and use it in every sentence."],
      ["For the party to keep quiet about who helped them", "\"There's no need to talk about the others.\""],
    ],
    caretaker: [
      ["To feed the party before any talk of business", "\"Eat first. We'll talk afterwards.\""],
      ["To keep the party off a dangerous road", "They tell you how many people took that road, and how many came back."],
      ["For the party to take one of their children along", "\"He'll be no trouble. He hardly eats.\""],
      ["To see to a wound one of the party has", "They stop listening: \"You're limping. Sit down and show me.\""],
      ["To find an orphan a home with the party", "\"You've kind eyes. Do you like children?\""],
      ["For the party to visit their sick friend on the way", "They hand you a basket: \"It's on your way. Nearly.\""],
      ["To hide from the party that somebody in the house is gravely ill", "\"She's only resting.\" And they don't let you past the doorstep."],
      ["To reconcile two of the party", "They sit two of you side by side and give you one pie between you."],
      ["To get medicine without saying who it's for", "\"How many drops do you give? Say, to a child?\""],
      ["For the party to promise to write to them", "They give each of you their address: \"Even if it's only two words.\""],
    ],
    dogmatic: [
      ["For the party to swear to tell the truth", "They hold out a book: \"Your right hand. Swear you'll tell the truth.\""],
      ["To find out which gods the party prays to", "\"Which god do you pray to? And by which rite?\""],
      ["For the party to be witnesses at a trial", "They write down every word you say: \"You'll repeat that before the judge?\""],
      ["To take a forbidden thing away from the party", "\"You do know that's forbidden?\" And they hold out a box for it."],
      ["To ask the party what they're afraid to ask their superiors", "\"A friend of mine has doubts…\" they begin, and blush."],
      ["For the party to bring a heretic to trial, alive", "\"Alive. There has to be a trial.\""],
      ["For the party not to travel on a holy day", "\"Not today. Today's a holy day. Tomorrow.\""],
      ["To get back a temple thing that ended up with the party by accident", "\"Where did you get that? Who sold it to you? When?\""],
      ["For the party to find them a way round the rule", "They leaf through the law book: \"Perhaps you can see something here?\""],
      ["To give the party a penance and forgive it", "\"Three prayers and one candle. And we'll say no more about it.\""],
    ],
    hermit: [
      ["To ask the party one question and be left in peace", "\"One question. And the door's behind you.\""],
      ["For the party to bring them a book from the city library", "\"I don't go there. There are people there.\" And they draw you a plan."],
      ["To hear exactly what the party saw", "\"No. From the beginning. What did it smell of there?\""],
      ["To find out how the party found their house", "\"Who told you that I live here?\""],
      ["To test their theory on the party", "\"Hold this. Is it warm? I'll write that down.\""],
      ["For the party to keep the neighbours away from them", "\"Tell them I've the plague. Tell them anything you like.\""],
      ["To trade one secret for another", "\"You know mine now. It's your turn.\""],
      ["For the party to guess what they aren't allowed to say", "\"I can't say it. But look there again.\""],
      ["To get rid of a dangerous book by giving it to the party", "\"Take it away. And don't read it at night.\""],
      ["For somebody to check their calculations", "They push a page towards you and look away: \"Well? Is it right?\""],
    ],
    broker: [
      ["To sell the party something it doesn't need", "\"Over the pass? In those boots?\" And they're already getting out another pair."],
      ["To hire the party away from whoever pays it now", "\"What are they paying you? I'll give you double.\""],
      ["To get a share of everything the party finds", "\"A tenth of it, and I'll tell you where to look.\""],
      ["For the party to help collect a debt", "\"No violence. Just stand beside me while I talk.\""],
      ["To find out how little the party will work for", "They offer a ridiculous sum, and watch who's offended."],
      ["For the party to guard a cargo and not ask what's in it", "They read you the list of goods, and skip one line."],
      ["To reach an agreement with the party before a competitor does", "\"Has anyone made you an offer yet? No? Then listen.\""],
      ["To turn the party's promise into a written contract", "\"That's very kind. Let's put it in writing.\""],
      ["To sell off goods before they're banned", "\"Half price, today only. No, don't ask why.\""],
      ["To find out what others have offered the party", "\"They say you've had a better offer. How much better?\""],
    ],
  },
  desire: {
    any: [
      ["To bring their brother home from the mines before winter", "They ask every traveller whether the road went past the mines, and who was working there."],
      ["To buy back the family house that was sold for debts", "\"The house on the corner used to be ours.\" And they name its price to the copper."],
      ["To get a letter from a daughter who's stopped writing", "A courier rides past, and they stop talking to see whether he'll pull up."],
      ["To get their child apprenticed to a good master", "They ask who taught you your trade, what it cost, and whether he takes pupils."],
      ["To be buried in their homeland, not here", "\"If I die, don't bury me here.\" They say it as if it were a joke."],
      ["To find out who their real parents were", "They ask older people whether a child went missing here thirty years ago."],
      ["To sleep one night without the same nightmare", "They rub their eyes and ask what you take to get to sleep."],
      ["To finish a song that a dead friend left unfinished", "They hum a tune, stop at the same place every time, and ask how you'd end it."],
      ["For an old friend to forgive them an old wrong", "They ask how one says sorry for something that happened years ago."],
      ["To go to sea once more while they still have the strength", "They ask which ships are in the harbour, and whether any of them needs hands."],
      ["To get their name off the wanted list", "They read every notice on the wall, and ask who the watch is looking for now."],
      ["To marry someone their family will never accept", "They hide the ring as soon as you notice it: \"Not a word to my father.\""],
      ["To find the thief who stole their mother's ring", "They ask whether anyone's tried to sell you an old ring lately."],
      ["To bring someone they loved back to life", "They ask what a temple charges to raise the dead. \"It's for a friend.\""],
      ["To get out of a bargain they made with a forest spirit", "They sprinkle salt on the doorstep, and ask how one breaks a bargain with a spirit."],
      ["To open a small inn and never take orders from anyone again", "They look round the room like an owner: \"The bar would be better over there.\""],
      ["To see the sea for the first time in their life", "They ask what the sea is like, and want to hear everything about it."],
      ["To find out who betrayed their company in the war", "They ask everyone who fought: which company, which year, who was in command?"],
      ["To pay off the debts their father left them", "They pay in small coins, count them twice, and ask for a receipt."],
      ["To learn to read before anyone finds out they can't", "\"My eyes are tired. Read it out for me, would you?\""],
      ["To win back the right to carry a weapon", "They look at your weapon and sigh: \"I used to have one like that.\""],
      ["To live to see a bridge built across the river", "They complain about the ferry, and ask if you know anyone who builds bridges."],
      ["To be cured of an illness they're hiding", "They cough into a handkerchief and quickly put it away: \"It's only the dust.\""],
      ["To make up with a sister they insulted at their father's funeral", "They ask how to make peace with someone who won't even open the door."],
      ["To find someone to leave their workshop to", "They hand you a tool and watch whether you hold it properly."],
      ["To leave this town for good and never explain why", "They ask which caravans are leaving soon, and whether they take passengers. \"Just curious.\""],
      ["To find out what was foretold about them when they were born", "They laugh at fortune-tellers, and then ask if you know a good one."],
      ["To get back the twin the fey took when they were children", "They speak of their twin as if he were alive: \"He'd be my height now.\""],
      ["For people to come to the temple of their forgotten god again", "They ask who you pray to, and start telling you about their own god."],
      ["To breed a horse that wins the duke's race", "They look your horse over first: teeth, legs, hooves. Only then you."],
      ["To give back something they stole without being found out", "They ask how you'd return a thing \"found on the road\" to its owner."],
      ["To save a friend from the gallows", "They ask whether the judge here takes bribes, and how many days are left."],
      ["To find a healer who won't ask questions", "They keep one arm under the cloak, and ask if you know a healer. \"A quiet one.\""],
      ["To get their village through the winter without hunger", "They ask what grain costs, what flour costs, and who might sell on credit."],
      ["To be the first to find a lost city", "They unroll a map and ask whether you've ever been where it's blank."],
      ["For someone else to inherit the title instead of them", "They wince at their own title: \"Don't call me that.\""],
      ["To see the death of the dragon that burned their village", "They ask whether you've ever killed something big. \"How big?\""],
      ["To recover their late mother's lost recipe", "They taste the dish, shut their eyes and shake their head: \"No. That isn't it.\""],
      ["To see what's inside the tower they've guarded for twenty years", "\"Twenty years I've stood at that door. So what's in there?\""],
      ["To find the only portrait of someone they loved", "They describe a face to you, and ask whether you've seen a portrait like it for sale."],
      ["To tell a child they once gave to strangers that it's theirs", "They keep asking after the smith's apprentice: \"How is he? Does he get enough to eat?\""],
      ["To put a stone with a name on it on a friend's unmarked grave", "They ask what a mason charges to carve one name."],
      ["To leave the thieves' guild and stay alive", "They cover the mark on their wrist, and ask whether anyone's ever left the guild."],
      ["To make one perfect violin before they die", "They show you their work, and at once tell you what's wrong with it."],
      ["To find out who set fire to their house", "They ask whether you were here on the night of the fire. They ask everyone."],
      ["To make peace between their two children before it's too late", "\"How do people make up in your family? Mine haven't spoken for a year.\""],
      ["To be rid of a curse before anyone finds out about it", "They won't touch silver: \"Put it on the table, please.\""],
      ["For their daughter's wedding to go ahead", "They talk of nothing but the wedding, and ask whether anyone's seen the groom."],
      ["To learn what was in a sealed letter they once delivered", "\"If you were carrying a sealed letter, wouldn't you want to look?\""],
      ["To win the lawsuit their grandfather started", "They begin to tell you about the lawsuit, and can't stop: dates, names, judges."],
      ["To find the stranger who saved their life when they were a child", "They ask armed travellers whether one of them ever pulled a child out of a river."],
    ],
    tyrant: [
      ["For the old general to bow to them, just once, in front of everyone", "\"The general didn't bow today, either.\" They say it as if in passing."],
      ["To have a statue in the square, bigger than their father's", "They ask what the square is missing. There's only one right answer."],
      ["For the last free village to swear loyalty to them of its own accord", "They ask what the free village says of them. \"Perhaps they need something?\""],
      ["For their son to start doing as he's told", "In front of you they give their son an order, and wait until he obeys."],
      ["To be thanked for a cruel order that once saved the town", "\"Somebody had to give that order.\" And they wait for you to agree."],
      ["For the captain who left them to come back and ask for his place", "They ask how the captain who left them is doing. \"Isn't he sorry yet?\""],
      ["For the whole council to vote for them, with nobody against", "They know everyone who voted against, and list them for you by name."],
      ["For bards to sing about their victory", "They tell you about the siege, and ask whether you know a good bard."],
      ["To spend one evening where nobody's afraid of them", "\"What do people talk about when I'm not there?\""],
      ["To take over the only city gate that isn't theirs", "They ask which gate you'll be leaving by, and who guards it."],
    ],
    machiavellian: [
      ["To get hold of a letter that could ruin the chancellor", "\"Ever carried the chancellor's letters? No? I'm only asking.\""],
      ["For everyone to owe them something, and to owe no one themselves", "\"Don't thank me. Just remember it.\""],
      ["To find out who else is secretly pulling the strings in this town", "They tell you about somebody's clever move, and watch whether you're surprised."],
      ["To be let into the small circle that really decides everything", "They list everyone who dined with the duke last night. They weren't invited."],
      ["To plant a spy in their rival's house", "\"Know a clever servant who needs work? Not in my house. In another one.\""],
      ["To outwit, just once, the old spy who taught them", "They tell you about their teacher's tricks, and how they'd answer each one."],
      ["To have a secret way out of the city, in case they have to run", "They ask how one can leave the city without going through the gate."],
      ["To put their own person at the head of the guild", "Twice in one evening they praise someone you've never heard of."],
      ["To find out what their own patron is hiding from them", "They ask what people say about their patron, and won't say why they ask."],
      ["To have one person they don't need to lie to", "You catch them lying, and they aren't angry: they're relieved."],
    ],
    duelist: [
      ["To fight again the one who beat them and let them live", "At that name they touch the scar on their neck, and ask where the man is now."],
      ["To meet, at last, someone who fights better than they do", "They ask who's the best fighter here, and the answer disappoints them."],
      ["To win the tournament their teacher never won", "They tell you how their teacher lost the final, as if it were yesterday."],
      ["To find a pupil worth teaching", "Without being asked, they correct the way you hold your weapon."],
      ["For a ballad to be made about them", "They ask whether people sing about them where you come from. \"Not yet? A pity.\""],
      ["To kill the monster on the pass, alone", "They ask you all about the monster, and add: \"Only no helpers.\""],
      ["To win back the sword they lost in a wager", "\"This sword's only for now. Mine is with someone else.\""],
      ["For an enemy to admit honestly how well they fight", "They ask what their last opponent said about them after the fight."],
      ["To beat the local record, no matter what it's for", "They ask what the record is here: in running, in beer, in throwing knives."],
      ["To prove that their most famous victory wasn't luck", "\"They say I was lucky that day. What do you think?\""],
    ],
    martyr: [
      ["For the family to admit that it lives on what they earn", "\"Nobody asks where our bread comes from.\" And they sigh."],
      ["For a plaque to be put up in their honour", "\"A small plaque would do. By the door, where everyone comes in.\""],
      ["For the sister who went away to see how hard they have it here", "Whatever you talk about, they come back to the sister who went away."],
      ["For somebody to order them to rest", "They yawn, say \"it's nothing\", and don't sit down until they're told to."],
      ["To be asked where the scar came from", "They roll up the sleeve so that the scar shows, and wait for a question."],
      ["To outlive the man who said they wouldn't last a year", "\"And he said I wouldn't see the spring.\" And they smile."],
      ["For the captain to admit that the defeat was his fault, not theirs", "\"I say nothing. I always say nothing.\" And they tell you the whole story."],
      ["To do it all alone, so that nobody can say they helped", "You offer to help, and they take the work out of your hands."],
      ["For the whole town to come to their funeral", "They tell you who came to the last funeral, and who only sent flowers."],
      ["To give someone the last thing they own and see them moved by it", "\"Take it. It's the last thing I have, but take it.\""],
    ],
    exalted: [
      ["To fill the hall again, as in their best year", "They tell you how many people came that night, and how often they were called back."],
      ["To be painted by the one artist who refused", "\"All these portraits are by others. He says he hasn't the time.\""],
      ["For the critic who tore them to pieces to praise them at last", "They can quote the bad review by heart, word for word."],
      ["For their name to be known in every port", "They ask whether people have heard of them where you come from."],
      ["For their old rival to have to applaud them", "They ask whether their rival is coming tonight, and where he'll be sitting."],
      ["To be loved by someone who doesn't know they're famous", "\"You really don't know who I am?\" And they look glad, not hurt."],
      ["To be young and beautiful again", "They ask you to guess their age, and hope for a smaller number."],
      ["To be declared a saint while they're still alive", "They ask how one becomes a saint here, and whether one has to die first."],
      ["To get back the leading part that was given to someone else", "They tell you at length what the new actor gets wrong in their old part."],
      ["For a famous pupil to say in public who taught her", "\"And did she say who her teacher was?\""],
    ],
    caretaker: [
      ["To have someone to bring up again", "They ask how old you are, and whether there's anyone looking after you."],
      ["To find the boy they took in, who ran away from them", "\"You didn't meet a red-haired boy on the road? He must be grown up by now.\""],
      ["To be the one people send for when there's trouble", "\"Next time send for me. Even at night.\""],
      ["To get the whole family round one table", "They count who'd come to supper, and fall silent at one name."],
      ["To thank the stranger who once took them in", "\"Somebody once took me in, too. I never found out who.\""],
      ["To make up for a patient they couldn't save", "By mistake they call you by someone else's name, and turn pale."],
      ["To open a home for orphans", "They ask whether many children sleep in the street where you come from."],
      ["For the family they work for to ask them to stay", "\"Well, it's time I was going,\" they say for the third time, and don't go."],
      ["To find out whether a man they once nursed got well", "They ask after a man with a burnt hand. They never learned his name."],
      ["To teach someone to heal while their hands still obey", "They show you how to set a bone, though you never asked."],
    ],
    dogmatic: [
      ["To get a sign from their god after years of silence", "Thunder rolls, and they look up: \"That was only thunder, wasn't it?\""],
      ["To burn every copy of a heretical book", "They ask what books you carry, and leaf through them."],
      ["To bring back the old calendar with its holy days", "They correct your date: \"By the true calendar it's the third today.\""],
      ["For the lord to answer to the law like everybody else", "\"Show me where it's written that the law isn't for the lord.\""],
      ["To return a stolen relic to the temple", "They ask whether anyone's offered you an old temple cup."],
      ["To be worthy of the teacher who ordained them", "\"My teacher would have done it better.\" They say so about everything they do."],
      ["For the guilty man to confess of his own free will", "\"It isn't too late to confess.\" And they put pen and paper in front of you."],
      ["To copy out the holy book without a single mistake", "Ink on their fingers. They tell you on which page they had to start again."],
      ["To bring a brother who's lost his faith back to it", "They ask how one talks to somebody who doesn't believe any more. \"It's my brother.\""],
      ["For somebody to tell them what to do, now that their order is gone", "\"And who gives you your orders?\" They ask it with envy."],
    ],
    hermit: [
      ["To find the last page of a book, which somebody tore out", "\"You haven't come across this book? How does it end?\""],
      ["To find out what the light over the marsh is", "They ask whether there was a light over the marsh last night. And what colour."],
      ["To have one person they can write letters to", "They ask whether letters get as far as where you live."],
      ["To read the writing on an ancient tomb", "They draw strange signs for you, and ask if you've seen any like them."],
      ["To learn whether anyone else survived their shipwreck", "They ask if you've heard of a ship called the Swallow. \"It's an old story. Never mind.\""],
      ["To have a room that nobody enters without asking", "They examine the bolt on the door: \"A good one. Who made it?\""],
      ["To see once more the comet they saw as a child", "They tell you the very day the comet comes back, and ask where you'll be then."],
      ["For somebody to confirm that they aren't imagining the voices", "\"Do you hear it, too?\""],
      ["To find a rare flower that grows in one valley only", "They ask what grows along your road, and write down every word."],
      ["To understand why the person they loved left them", "\"When people leave, why do they never say why?\""],
    ],
    broker: [
      ["To be the only one in the city with the right to sell salt", "They ask what salt costs in the towns you've been through."],
      ["To buy out their partner's share cheaply", "\"My partner works so hard. It's time he had a rest, don't you think?\""],
      ["To open a warehouse on the other side of the border", "They ask how long the queue is at the customs house, and who takes bribes there."],
      ["For people to take their word without a contract", "\"Ask anyone here whether I keep my word.\" And they wait for you to ask."],
      ["To sell the business while the price is high", "They ask whether you think prices will go on rising. They ask everyone."],
      ["To buy something its owner won't sell", "They tell you how much they've already offered for it. \"And still he won't!\""],
      ["To sell their father's shop without regretting it", "They name a price for the shop, and then: \"No. I need to think it over.\""],
      ["To close a deal with the dwarves before spring", "They ask you how to say \"agreed\" in Dwarvish."],
      ["To have customers who come back every year", "They write down your name and what you like: \"For next time.\""],
      ["To know whether anyone would be their friend without the money", "\"If I hadn't a copper to my name, would we be talking?\""],
    ],
  },
  fear: {
    any: [
      ["That the local priest, who knows their real name, will give them away", "When the priest is mentioned, they change the subject."],
      ["That somebody will recognise their voice from a robbery", "With strangers they speak in a whisper: \"It's my throat.\""],
      ["Fire: once they nearly burned alive", "They sit far from the hearth and ask you to put out the candle."],
      ["That their child will learn it isn't theirs by blood", "Someone says who the child takes after, and they quickly talk about something else."],
      ["Dying young of a weak heart, as their father did", "On the stairs they stop, a hand to the chest: \"It's nothing. It'll pass.\""],
      ["Falling asleep: something talks to them in their dreams", "It's late, and they pour more strong tea: \"Let's talk a little longer.\""],
      ["The ghost of a captain they once robbed", "They throw a coin into every well: \"That's for the captain.\""],
      ["That they'll be sent back to prison", "At the word \"watch\" they look round at the door."],
      ["That somebody will find the love letters they've hidden", "They keep checking whether one drawer is locked."],
      ["Deep water: they can't swim", "\"Isn't there a road that doesn't cross the river?\""],
      ["That the illness will come back", "\"Look, there's no spot on my neck, is there?\""],
      ["Ending up on the street again with nothing", "They eat to the last crumb and hide the crust in a pocket."],
      ["That one of their own people is informing on them", "A servant comes in, and they say nothing until the door shuts behind him."],
      ["That people will find out they were born with magic", "A cup slides along the table by itself, and they catch it: \"The table's crooked.\""],
      ["That the war will come back here", "They ask whether there are soldiers on the roads, and which way they're going."],
      ["Going blind", "They squint at the page, hold it farther off, and ask if it isn't dark in here."],
      ["A black dog that follows them from town to town", "\"There's no black dog out there, is there?\""],
      ["That their secret marriage will come out", "They turn the ring on their finger and say they've never been married."],
      ["That the accounts will be checked and show how much they've stolen", "\"And why do you need the accounts?\" they ask, as soon as money comes up."],
      ["Their own brother, who's just been let out of prison", "They ask who's there before they open. The lock on the door is new."],
      ["Being buried alive again: it's happened to them once", "They won't go down to the cellar, and ask you not to shut the door."],
      ["That their patron will call in an old debt", "\"I've no debts,\" they say, though you didn't ask."],
      ["Their own temper: they once killed a man in anger", "You annoy them, and they shut their eyes and count to ten."],
      ["That somebody younger will take their place", "They find fault with the apprentice over every trifle."],
      ["That it'll come out they poisoned their old master", "Of the old master's death they say one word: \"Heart.\""],
      ["The day on which, a prophecy says, they'll die", "They ask what day it is today, and breathe out."],
      ["The plague: they've lived through one already", "They sit farther away and ask whether you have a fever."],
      ["Being left all alone when their old mother dies", "They break off to listen to the coughing behind the wall."],
      ["That the monster they keep locked in the cellar will break out", "They check the cellar door, and ask whether you can hear scratching."],
      ["That people will learn the enemy took the town because of their mistake", "\"Nobody could have known!\" they say, as soon as the siege is mentioned."],
      ["The forest at night: they once got lost in it", "\"Not through the forest. Better to go round, even if it's an hour longer.\""],
      ["That an innocent man will hang for what they did", "They ask what will happen to the man who's been arrested. \"Is there any proof?\""],
      ["That the monster that once took on their looks will come back", "They test their friends: \"What was my dog called?\""],
      ["That their hands will fail them and they'll lose their trade", "They hold the cup in both hands, so that no one sees it shake."],
      ["The tax collector: they haven't paid for three years", "\"You're not from the tax collector, are you?\" That's their first question."],
      ["That their letter of warning came too late", "They ask how many days the post takes from the south, and count on their fingers."],
      ["That someone will find out they deserted from the army", "\"Where do you serve?\" They sit down with you only once they've heard the answer."],
      ["Another hungry winter", "They cut the bread very thin, and count the slices."],
      ["That somebody will learn whose body is walled up in their cellar", "At the word \"cellar\" they laugh too loudly and lead you away."],
      ["The revenge of a god they once insulted", "At that god's name they go quiet, and ask you not to say it again."],
      ["That their old gang will find out where they live", "\"Who told you where to find me?\" is the first thing they ask."],
      ["Crowds: they were once nearly trampled at a fair", "\"Let's talk somewhere else. There are too many people here.\""],
      ["That the medicine they can't live without will run out", "They shake a small bottle, listen to what's left, and ask where there's a healer."],
      ["That their father will learn they lost his money at dice", "\"Not a word about dice in front of my father.\""],
      ["That people will learn why they were expelled from the academy", "\"The academy? A dull place.\" And they talk about something else."],
      ["That the truce will break because of them", "They ask everyone to put their weapons away: \"Please. Not today.\""],
      ["Snakes", "They beat the grass with a stick before every step."],
      ["Magic: a spell once killed someone close to them", "\"If you must cast something, not near me.\""],
      ["Being the last of their family", "They ask whether you've ever met anyone with their surname."],
      ["That somebody will dig up the body they buried in the field", "\"Don't go across the field. It's all bog.\""],
      ["That their friends will vanish as soon as the money runs out", "They pay for everyone, and ask whether you'll come again tomorrow."],
    ],
    tyrant: [
      ["That the guards will stop obeying them", "They give the guards a pointless order, just to see it carried out."],
      ["That the whole town laughs at them behind their back", "Someone laughs nearby, and they ask: \"What's so funny?\""],
      ["That somebody saw them cry at the funeral", "They ask who else was at the funeral, and what they saw."],
      ["That people will pity them like someone weak", "They stumble, and snap at whoever holds out a hand."],
      ["That their most loyal servant will one day say \"no\"", "\"You're with me, aren't you?\" they ask their servant again and again."],
      ["That people will learn what orders they gave during the war", "\"It was war,\" they say, though nobody asked."],
      ["That nobody will come to their feast", "\"How many have said yes? And how many will really come?\""],
      ["That their old teacher will tell everyone how they used to stammer", "They stop before some words, and choose a different one."],
      ["That people will notice how their hands shake", "They sign nothing in front of you: \"Later.\""],
      ["Growing old and helpless while the heirs are waiting", "\"How do I look?\" And only one answer will do."],
    ],
    machiavellian: [
      ["That there's no plot against them at all, and they've wasted years on it", "They see a plot in everything: who sits where, who pours for whom."],
      ["That their pupil is cleverer than they are now", "\"What does my old pupil say about me? Word for word, please.\""],
      ["That a letter in their own hand will turn up somewhere", "They write nothing themselves: they dictate, and others write."],
      ["Somebody who wants nothing from them", "\"What do you want?\" You say \"nothing\", and they look worried."],
      ["That two people they've told different lies will compare them", "\"You haven't talked to the steward yet? No? Good.\""],
      ["Being the last to find out", "\"I've known that for ages,\" they say to any news, and ask for details."],
      ["That their own patron is about to betray them", "\"Did my patron say anything about me? Think carefully.\""],
      ["A truth spell", "A priest or a mage comes in, and they suddenly have urgent business."],
      ["That they've grown fond of someone, and it makes them weak", "They mention one name, and at once add something nasty about it."],
      ["That there's a hole in their plan", "\"And if he doesn't come? And if it rains?\" They go over it all again."],
    ],
    duelist: [
      ["That in their most famous fight the other one let them win", "\"What do people say about that fight? Nothing odd?\""],
      ["That their sword hand will fail them", "They rub their wrist, and hide the hand as soon as you look."],
      ["That an opponent will refuse to fight and simply walk away", "\"What, you won't even draw?\" they ask, at a loss."],
      ["Dying in some alley where nobody sees", "They walk only in the middle of the street, where there's light and people."],
      ["That they've grown slower", "They catch a falling cup and ask: \"That was quick, wasn't it?\""],
      ["That people let them win out of pity", "\"Again! And properly this time.\""],
      ["A quiet old age by the fire", "They ask what people do here of an evening, and shudder at the answer."],
      ["That a pupil they sent out too early will be killed", "\"Have you met a young fighter with a blue ribbon? Is he alive?\""],
      ["Losing to a cheat", "\"Sleeves first,\" they say, even before a game of dice."],
      ["That nobody here has heard of them", "They give their full name. Then once more, louder."],
    ],
    martyr: [
      ["That their sacrifice was for nothing", "They explain, yet again, why there was no other way."],
      ["That somebody had it worse than they did", "You mention a trouble of yours, and they tell you a bigger one of theirs."],
      ["Getting well: then everyone will forget them", "The bandage has been on since spring. \"No, no, it still hurts.\""],
      ["That the one they gave everything up for has forgotten them", "\"Do they ever speak of me there? Not that it matters.\""],
      ["That the new helper will manage better than they do", "They do everything over again after the new helper, sighing."],
      ["That one day nobody will need their help", "\"Are you sure you don't need anything?\" They ask for the third time."],
      ["Being told: \"Enough, we can manage without you\"", "\"And who'd do it, if not me?\" they say, before anyone's said a word."],
      ["That someone will count how often others have helped them", "\"Not that I'm counting.\" And they tell you exactly how often they helped."],
      ["Being caught enjoying themselves", "You come in, and the smile is gone at once."],
      ["Being told: \"We never asked you to\"", "\"I know, nobody asked me to.\" They say it before you can."],
    ],
    exalted: [
      ["That someone younger and prettier will take their place", "They stand so as to hide the young newcomer from you."],
      ["Silence instead of applause", "\"Well? How was it?\" they ask, almost before they've finished."],
      ["That they're losing their voice", "They sip something warm and won't sing: \"Not tonight.\""],
      ["That people will learn they write their admirers' letters themselves", "They show you letters from admirers. The handwriting's the same on all of them."],
      ["That somebody will see them without their make-up", "They keep you waiting outside the door: \"Not yet! One moment!\""],
      ["Hearing an honest opinion of themselves", "\"Only be honest,\" they ask, and turn pale as you begin."],
      ["That everyone is looking at somebody else", "You look away, and they start talking louder."],
      ["That people will find out they come from a poor village", "They let slip a village word and laugh: \"I must have picked it up somewhere.\""],
      ["That somebody else will go on stage instead of them", "They've a fever, but won't lie down: \"And who'd go on? Him?\""],
      ["Being remembered only for their one failure", "\"Tell any story you like, only not that one.\""],
    ],
    caretaker: [
      ["That a man they nursed back to health will kill someone", "\"That patient of mine: he hasn't hurt anyone, has he?\""],
      ["Getting a gift they can never repay", "You give them something, and they at once give you something back."],
      ["The day their last child leaves home", "\"Do the young ones really have to go so far?\""],
      ["That it was their medicine that killed the patient", "They smell the bottle twice before they pour."],
      ["That someone in their house will go hungry", "They fill your plate again before you've finished."],
      ["Becoming a burden to their own children", "You come in, and they hide the walking stick: \"I don't need it.\""],
      ["That a child they're bringing up would be better off without them", "\"Perhaps the boy would be better off in town? With rich people?\""],
      ["That somebody will call for help in the night, and they won't hear", "They sleep in their clothes, and ask whether you heard a knock."],
      ["That their own child won't forgive them for caring more about others", "They talk for hours about other people's children, and say two words about their own."],
      ["Having to turn someone down", "They've promised the same evening to three people, and don't know what to do."],
    ],
    dogmatic: [
      ["That there's a mistake in the holy book they live by", "They won't hear of another translation: \"There's only one true one.\""],
      ["That they condemned an innocent man", "They quote the sentence word for word, and look away when you ask his name."],
      ["That the miracle they saw was a trick", "Someone doubts it, and they almost shout: \"With my own eyes!\""],
      ["That their dreams are sinful", "They ask whether a person answers for what they dream."],
      ["That the head of their temple no longer believes in the god", "\"How did you find the sermon? Nothing strange in it?\""],
      ["Making one exception: a second will follow the first", "\"If we allow it once…\" And they shake their head."],
      ["That no one hears their prayers", "They pray aloud, and then stop to listen."],
      ["The question they can't answer: why the gods allow evil", "\"A child once asked me why the gods are silent.\" And they fall silent themselves."],
      ["That they enjoy punishing people", "They wash their hands and repeat: \"It's only my duty.\""],
      ["That unbelievers can be good people, too", "They tell you how an unbeliever saved them, and at once add: \"By chance.\""],
    ],
    hermit: [
      ["That somebody here will recognise them", "\"Which town are you from?\" They relax only when they've heard the answer."],
      ["That guests will come, and stay for a long time", "\"How long are you here for?\" they ask instead of a greeting."],
      ["That someone has read their diary", "\"Has anybody touched anything here?\""],
      ["That their discovery will be made into a weapon", "They explain everything but the last step: \"That I won't tell.\""],
      ["That they've forgotten how to talk to people", "They begin a sentence, stop, and begin again more quietly."],
      ["Being asked something they don't know", "\"I need to think,\" they say, and think so long that it's awkward."],
      ["Noise, crowds, a feast under the windows", "In the middle of the talk they close the shutters: \"It's loud out there.\""],
      ["That somebody is watching them", "They go to the window, look out, and draw the curtain."],
      ["Dying alone, and all their notes being lost", "\"Will you come by in spring? Just to look in.\""],
      ["Growing used to someone and then losing them", "They thank you for the present, and don't open it."],
    ],
    broker: [
      ["That they'll be paid in false coin", "They drop each of your coins on the table and listen to it ring."],
      ["That the ship with their goods has gone down", "They ask what the weather's like at sea, for the second time this morning."],
      ["That the buyer will leave without buying", "You say nothing, and they lower the price themselves."],
      ["That they've sold too cheap", "You agree at once, and they're upset: \"Wait…\""],
      ["That someone will find their second ledger, the true one", "They show you one ledger, and push the other under the table."],
      ["Lending to a friend and losing both the money and the friend", "\"We're friends. That's why it goes in writing.\""],
      ["Somebody who can't be bought", "They name a sum, double it, and look more and more worried."],
      ["That word will go round that they're ruined", "They order the most expensive wine, loudly, so that everyone hears."],
      ["Dying with debts unpaid", "They write down even the copper they owe you for bread."],
      ["That a buyer will bring back the cursed thing they sold him", "\"No returns,\" they say, before you've shown them anything."],
    ],
  },
  line: {
    any: [
      ["Won't harm a child, whoever's it is", "A child runs past, and they fall silent and put the knife away."],
      ["Won't lie under oath", "Ask them to swear, and they correct what they've just said."],
      ["Won't hurt anyone who's eaten at their table", "They give you bread: \"Now nobody will touch you here.\""],
      ["Won't go down into the crypt again, however much you pay", "At the word \"crypt\" they shake their head: \"Once was enough.\""],
      ["Won't give up their brother, though they've quarrelled with him", "\"My brother's a swine. But I won't tell you where he is.\""],
      ["Won't take money for healing", "You reach for your purse, and they wave it away: \"Not for this.\""],
      ["Won't say the name of the dead", "They say \"the one who's gone\", and never the name."],
      ["Won't open the gate after sunset, not even for the king", "\"The sun's down. Come in the morning. That goes for the king, too.\""],
      ["Won't abandon their animals", "First they ask where the horse will stand, and only then where they'll sleep."],
      ["Won't kill anyone again: they've sworn it", "They show you a sword tied into its scabbard: \"It stays there.\""],
      ["Won't take money that somebody died for", "They ask where the money's from, and push it back."],
      ["Won't have dealings with necromancers", "At the word \"necromancer\" they spit and get up from the table."],
      ["Won't hand over anyone they've given shelter to", "\"Whoever's under my roof is my guest. That's all.\""],
      ["Won't miss evening prayer, whatever happens", "The bell rings, and they get up in the middle of your sentence."],
      ["Won't part with their dog", "\"The dog comes with me, or I don't come.\""],
      ["Won't sign anything they haven't read", "They read the paper to the end, then once more, then the back."],
      ["Won't let anyone into the locked room", "\"Any room but that one.\" And a hand goes to the key."],
      ["Won't break the truce, even if the others have", "\"They broke it. We won't.\""],
      ["Won't cross the river: there's a blood feud on the other side", "They ask you to take a message across: \"I can't go there.\""],
      ["Won't drink a drop: they once drank away everything they had", "They turn their cup upside down: \"Not for me, thank you.\""],
      ["Won't sell their father's sword", "They'll name a price for anything in the room, except the sword on the wall."],
      ["Won't swear by any god", "\"No oaths. Here's my hand, and that'll have to do.\""],
      ["Won't let a guest pay", "You offer to pay, and they take offence: \"Put that away at once.\""],
      ["Won't use poison", "They drink from your cup first: \"You see? It's clean.\""],
      ["Won't hear a bad word about the old queen", "At a joke about the old queen they stand up: \"Take that back.\""],
      ["Won't fight on holy ground", "At the temple they take off their sword without being asked: \"Not here.\""],
      ["Won't send others where they wouldn't go themselves", "\"Me first.\" And they're already lacing up their boots."],
      ["Won't let the old oak be cut down", "They ask you not to tie your horse to the old oak: \"It's older than all of us.\""],
      ["Won't take a job against people they know", "\"The name first. If I know them, find somebody else.\""],
      ["Won't ask for help, however bad things are", "They tell you how bad things are, but don't ask you to help."],
      ["Won't leave the dead unburied, not even enemies", "\"First we bury them. All of them. Then we go.\""],
      ["Won't leave their post until they're relieved", "\"My relief isn't here yet. I'm not going anywhere.\""],
      ["Won't use magic on anyone's mind", "Before you talk they take off a magic ring: \"So that it's fair.\""],
      ["Won't tell the widow how her husband really died", "\"Not in front of her,\" they whisper."],
      ["Won't go anywhere without their old father", "\"And who'll look after Father?\" they ask about every plan of yours."],
      ["Won't work for the thieves' guild again", "They see the guild's mark, and give the money back at once."],
      ["Won't give away their map, only show it", "They let you look at the map, but don't let go of it."],
      ["Won't open someone else's letter", "\"It isn't addressed to me.\" The letter's a year old, and the seal is whole."],
      ["Won't strike first", "\"Go on, begin. I'll wait.\""],
      ["Won't take back the one who left them", "\"Don't even ask,\" they say, as soon as they hear the name."],
      ["Won't work on the day their village burned", "\"Any day but the ninth. On the ninth I don't work.\""],
      ["Won't let someone else be blamed for what they did", "\"It was me,\" they say, before you've finished the question."],
      ["Won't say who told them", "\"People talk. Which people, don't ask.\""],
      ["Won't cheat at cards, though they'll gladly cheat at anything else", "They let you cut the deck, and show you their sleeves: \"All fair here.\""],
      ["Won't take their gloves off in front of people", "Everyone's sweating, and they keep their gloves on: \"I'm comfortable.\""],
      ["Won't serve the crown again, ever", "They see the royal seal, and give the letter back unread."],
      ["Won't allow magic in their house", "\"If you want to cast something, go outside.\""],
      ["Won't lie to the dying", "A sick man asks whether he'll live, and they say nothing."],
      ["Won't say where the runaways are hidden", "They talk gladly about everything, and fall silent at the word \"barn\"."],
      ["Won't let strangers near their well", "\"Sit, sit. I'll bring the water.\""],
      ["Won't take sides between two feuding families", "\"I greet them both. Don't ask me whose side I'm on.\""],
    ],
    tyrant: [
      ["Won't give way when they're asked in front of people", "\"Come to me with that in private.\""],
      ["Won't take back an order, even a foolish one", "\"An order is an order,\" they say, though they can see it's foolish."],
      ["Won't sit lower than a guest", "They have another chair brought for you, a lower one."],
      ["Won't ask for anything twice", "\"I've said it once.\" And they won't repeat it."],
      ["Won't forgive an insult, however small", "\"I'll remember that,\" they say, quite calmly."],
      ["Won't let anyone else punish their people", "\"He's mine to punish, and nobody else's.\""],
      ["Won't negotiate when they're threatened with weapons", "Someone touches a weapon, and they get up: \"This talk is over.\""],
      ["Won't run away, even when it would be wise", "\"Unsaddle the horses. I'm staying.\""],
      ["Won't admit there's something they don't know", "\"Naturally, I knew that,\" they say of something they can't have known."],
      ["Won't sit at one table with the man who saw them beg", "\"Is he in there? Then I won't come in.\""],
    ],
    machiavellian: [
      ["Won't agree until they know everyone who's involved", "\"Who sent you? Who else knows? Who's paying?\" Only then do they listen."],
      ["Won't put anything in writing", "\"Why write it down? Isn't my word enough?\""],
      ["Won't give away their informer at court", "You ask how they know that, and they smile and change the subject."],
      ["Won't do anything in anger", "The ruder you are, the more polite they become."],
      ["Won't betray the teacher who taught them everything", "They mock everyone in town but one: \"Leave him out of it.\""],
      ["Won't meet anywhere with only one way out", "They choose the place themselves, and ask about a back door."],
      ["Won't promise anything outright", "\"Let's say I see no reason to refuse.\""],
      ["Won't kill anyone who may still be useful", "\"Dead, he's no use to anyone. Leave him to me.\""],
      ["Won't use anyone's family against them", "\"Leave the children out of this,\" they say, unexpectedly firm."],
      ["Won't admit that something took them by surprise", "\"As I expected,\" they say, a little too quickly."],
    ],
    duelist: [
      ["Won't fight without giving their name first", "Before a fight they give their name and their teacher's, and wait for yours."],
      ["Won't fight with a better weapon than the other has", "\"You've no shield? Then I don't need one, either.\""],
      ["Won't fight the wounded or the drunk", "\"Come back when you can stand.\""],
      ["Won't use a poisoned blade", "They smell the blade they're offered, and give it back."],
      ["Won't let anyone fight in their place", "\"Nobody fights my fights for me.\""],
      ["Won't finish off someone who's surrendered", "\"He's surrendered. It's over.\""],
      ["Won't lose on purpose, for any money", "You name the sum, and hear: \"Get out.\""],
      ["Won't take credit for someone else's victory", "\"It wasn't me. It was that one there, with the limp.\""],
      ["Won't attack an unarmed man", "They throw you a sword: \"Pick it up.\""],
      ["Won't break a promise they've shaken hands on", "\"We shook hands on it. That's enough for me.\""],
    ],
    martyr: [
      ["Won't stop until the work is finished", "They can hardly stand: \"Just this row, and that's it.\""],
      ["Won't take pay for their work", "\"Money? After everything I've done for you?\""],
      ["Won't leave the sick person they're nursing", "\"You go. I'll sit here. I always sit here.\""],
      ["Won't say straight out what they need", "\"I don't need anything.\" And a heavy sigh."],
      ["Won't sit down while others are working", "They serve everyone, and eat standing up."],
      ["Won't forgive the one who went away and left them", "\"I'm not angry,\" they say, and name the very day it happened."],
      ["Won't accept a gift for themselves", "\"Give it to somebody who needs it more.\""],
      ["Won't admit to their family that they've no strength left", "\"I'm managing,\" they say, and hold on to the table."],
      ["Won't break a promise they made to someone who's dead now", "\"A promise is a promise. Even if he's not here any more.\""],
      ["Won't choose anything for themselves", "\"I'll have whatever's left.\" And they watch what you take."],
    ],
    exalted: [
      ["Won't go on stage if their first teacher is in the hall", "They peep out from behind the curtain: \"Is he there? Grey-haired, in the corner?\""],
      ["Won't let a rival be praised in front of them", "You praise the rival, and they're suddenly in a hurry."],
      ["Won't go out looking untidy, even in a fire", "\"Let it burn. My hair first.\""],
      ["Won't admit that someone else wrote their best song", "You ask who wrote it, and hear: \"Who do you think?\""],
      ["Won't disappoint a child who believes in them", "For a child they do the same trick a fifth time, smiling."],
      ["Won't perform for an empty hall", "\"How many are there? Ten? Then not tonight.\""],
      ["Won't agree to be second", "\"Second? After whom?\""],
      ["Won't talk about the accident that left the scar", "They turn their other side to you: \"Look from here.\""],
      ["Won't give up their title, even for a day", "You leave out the title, and they add it themselves."],
      ["Won't give back presents from admirers", "\"It was given to me. Let him ask as much as he likes.\""],
    ],
    caretaker: [
      ["Won't wake a sick man, even for something important", "A finger to their lips: \"Quiet. He's only just fallen asleep.\""],
      ["Won't take payment for kindness", "\"Put that away. You'll hurt my feelings.\""],
      ["Won't give away a secret a child told them", "\"It's a secret. A child's, but a secret.\""],
      ["Won't leave anyone behind on the road", "They count heads: \"One's missing. We're waiting.\""],
      ["Won't choose who to save and who not to", "\"Don't ask me that. Both of them.\""],
      ["Won't give up on a hopeless patient", "\"He's better today,\" they say, though he isn't."],
      ["Won't slip anyone a potion, even for their own good", "\"He should know what he's drinking.\""],
      ["Won't talk about the child they lost", "You ask if they have children, and they go to stir the soup."],
      ["Won't stand by while someone is being beaten", "They step in between: \"That's enough.\""],
      ["Won't hand a sick man over to the watch", "\"First he gets well. Then do as you like.\""],
    ],
    dogmatic: [
      ["Won't sit where people laugh at the faith", "Someone jokes about the gods, and they get up and leave."],
      ["Won't take a bribe", "They write down how much you offered. And your name."],
      ["Won't go into the temple of another god", "\"I'll wait outside.\" And outside it's raining."],
      ["Won't speak after sunset: they've taken a vow", "The sun goes down, and they show you by signs: tomorrow."],
      ["Won't destroy a book, even a forbidden one", "\"Locked away, yes. Burned, never.\""],
      ["Won't condemn anyone without hearing them out", "\"Let him speak for himself first.\""],
      ["Won't let the sacred fire go out", "In the middle of the talk they go to top up the oil in the lamp."],
      ["Won't shorten a rite, even when there's no time", "\"There is a shorter one. It takes an hour.\""],
      ["Won't hide a criminal from the law", "\"Better not tell me where he is. I'd have to say.\""],
      ["Won't take off the sign of their order, even in danger", "You ask them to hide the sign, and they wear it over the cloak."],
    ],
    hermit: [
      ["Won't take on a pupil again", "\"I've had one pupil already. No.\""],
      ["Won't show work that isn't finished", "\"It isn't ready.\" And they cover the page with a hand."],
      ["Won't go to the city", "\"To the city? No. Let the city come here.\""],
      ["Won't lie about what they've found", "\"I won't tell you. But I won't lie to you, either.\""],
      ["Won't say why they left people behind", "\"Why do I live here? The air's good.\""],
      ["Won't let anyone touch their papers", "\"Don't touch! Everything's just where it should be.\" It's chaos."],
      ["Won't use what they know about you against you", "\"I know who you are. It's no business of mine.\""],
      ["Won't let anyone stay the night", "\"You'll be gone before dark? Good.\""],
      ["Won't pass off a guess as the truth", "\"I don't know. I have a guess, but that isn't the same.\""],
      ["Won't talk when they're being hurried", "You hurry them, and they stop talking altogether."],
    ],
    broker: [
      ["Won't sell bad goods", "\"Not that one. It'll break in a week.\""],
      ["Won't break a signed contract", "They read you the clause: \"It's a pity, of course. But it's signed.\""],
      ["Won't trade in people", "\"People aren't goods. This talk is finished.\""],
      ["Won't say who their other customers are", "\"I don't talk about customers. Not about you, either, by the way.\""],
      ["Won't lend money to gamblers", "They see dice in your hands, and take back their offer."],
      ["Won't sell something they've already promised to someone else", "\"It's sold. Yes, even if you offer more.\""],
      ["Won't make money on a funeral", "\"For a funeral? Then at cost.\" And they don't haggle."],
      ["Won't pay for goods they haven't seen", "\"Show me first. Then we'll talk.\""],
      ["Won't talk business in front of children", "A child comes in, and suddenly they're talking about apples."],
      ["Won't write off a debt, but will let you work it off", "\"No money? There's work.\""],
    ],
  },
};
// </DOSSIER_TABLES>

/**
 * The dossier on someone. Desire and Fear are LEVERS: once the party knows
 * them (Read, or the GM tells them), an ask that plays on one gets +2. The
 * Line is what no ask will get out of them: worth finding out before you ask
 * (a Question). Manner is for playing them. The Agenda (`intent`) is the fifth
 * field, kept beside these in the flags. Dice for all five: DOSSIER_TABLES.
 * `what` stands beside the field's name, in sight: what goes there, and what
 * it does (the user, 2026-12-28: «не з усім ясно що робити»).
 */
const PROFILE_POINTS = [
  {
    id: "desire",
    label: "Desire",
    icon: "fa-gem",
    placeholder: "What do they want above all?",
    what: "what they long for most · +2 for whoever plays on it",
    hint: "Once the party knows it, words that promise it get +2. A Seduce plays on it.",
  },
  {
    id: "fear",
    label: "Fear",
    icon: "fa-ghost",
    placeholder: "What do they dread losing or facing?",
    what: "what they fear most · +2 for whoever plays on it",
    hint: "Once the party knows it, words that press on it get +2. A Blackmail plays on it.",
  },
  {
    id: "mask",          // saved data keeps the id
    label: "Manner",
    icon: "fa-masks-theater",
    placeholder: "How do they talk and behave?",
    what: "how they talk and behave",
    hint: "Play it from the first word: it's how the table will remember them. No rule hangs on it.",
  },
  {
    id: "line",
    label: "The Line",
    icon: "fa-hand",
    placeholder: "What will they never do?",
    what: "what they'll never do · such an ask gets a “no”, with no roll",
    hint: "Whatever they're offered. If the party asks for exactly this, they refuse, and nobody rolls.",
  },
];
/** The dossier's five fields in the order a GM plays them: what shows at once, what they're after now, what they hide. */
const DOSSIER_ORDER = ["mask", "intent", "desire", "fear", "line"];

/**
 * A bond is a TYPE — who they are to each other, set by the story (the GM, or
 * the player who invests a String in a new bond) — and a STRENGTH 0–3 ●, its
 * degree. A roll never renames it (the user, 2026-11-04: «є різні відносини і
 * крапочки просто визначають їх ступінь»). Per ●, against that person:
 *   school  — +1 on maneuvers of that approach;
 *   edge    — +1 when this skill rolls (not on top of the approach's +1);
 *   cost    — −1 when this skill rolls: what the relationship forbids;
 *   hostile — −1 on any approach but its own: they won't hear you out;
 *   guilt   — a Pressure win against them leaves you Guilty;
 *   guard   — THEIR bond toward you is their guard (v2): −1 = their guard is
 *             down for you (DC −● when you ask them), +1 = wary (DC +●).
 *   aura    — within reach of each other, in a fight or not (bond-powers.js),
 *             on the sheet by itself: `per` — its lever, +1 a ●; `plus` —
 *             one more lever, +1, from ●●; `minus` — what it costs, flat.
 *             Several bonds sum; each lever capped at ±3. No type gives
 *             attack rolls AND damage (the user, 2026-11-15: «не будеш
 *             поєднувати + до шкоди і попадання в одному, бо воно плутає»).
 *   mirror  — the type the other side holds (mentor ↔ protégé, sworn ↔ liege);
 *             the rest are the same on both sides.
 * ●● opens the type's ability (BOND_ABILITIES); ●●● its signature
 * (BOND_SIGNATURES) — each once per long rest. Restored from v1.52–v2.0.
 */
const BOND_TYPES = [
  { id: "stranger",  label: "Stranger",  icon: "fa-circle-question", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-stranger.svg",          school: null,
    hint: "Barely acquainted. No bond effect yet — invest a String to make them someone to you." },
  { id: "ally",      label: "Ally",      icon: "fa-handshake", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-ally.svg",                school: "order", edge: "per", cost: "dec", guard: 0,
    aura: { label: "Side by side", per: "attack", plus: { ac: 1 } },
    hint: "A shared cause. Per ●: +1 with Reason, +1 Persuasion (they trust your word), −1 Deception (they see your games)." },
  { id: "friend",    label: "Friend",    icon: "fa-mug-hot", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-friend.svg",                  school: "attention", edge: "per", cost: "itm", guilt: true, guard: -1,
    aura: { label: "They have your back", per: "save", plus: { ac: 1 } },
    hint: "Genuine warmth. Per ●: +1 with Heart, +1 Persuasion, −1 Intimidation (your threats ring hollow). Pressure on a friend leaves you Guilty." },
  { id: "family",    label: "Family",    icon: "fa-house-chimney", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-family.svg",            school: "attention", edge: "ins", cost: "dec", guilt: true, guard: -1,
    aura: { label: "Close ranks", per: "ac", plus: { save: 1 } },
    hint: "Blood or chosen. Per ●: +1 with Heart, +1 Insight (you know them), −1 Deception (they know when you lie). Pressure on your own leaves you Guilty." },
  { id: "crush",     label: "Crush",     icon: "fa-heart-pulse", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-crush.svg", school: "attention", edge: "prf", cost: "ins", guard: -1,
    aura: { label: "Showing off", per: "damage", plus: { check: 1 } },
    hint: "Longing. Per ●: +1 with Heart, +1 Performance (you shine for them), −1 Insight (you see what you want to see)." },
  { id: "lover",     label: "Lover",     icon: "fa-heart", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-lover.svg",                    school: "attention", edge: "ins", cost: "itm", guilt: true, guard: -1,
    aura: { label: "For each other", per: "ac", plus: { attack: 1 } },
    hint: "Hearts entangled. Per ●: +1 with Heart, +1 Insight (you read them), −1 Intimidation (you cannot frighten them). Pressure on a lover leaves you Guilty." },
  { id: "mentor",    label: "Mentor",    icon: "fa-graduation-cap", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-mentor.svg",           school: "attention", edge: "ins", cost: "dec", mirror: "protege", guard: -1,
    aura: { label: "Their teaching", per: "attack", plus: { spellDC: 1, maneuverDC: 1 } },
    hint: "They shaped you. Per ●: +1 with Heart, +1 Insight, −1 Deception (you cannot fool your teacher)." },
  { id: "protege",   label: "Protégé",   icon: "fa-seedling", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-protege.svg",                 school: "attention", edge: "per", cost: "itm", guilt: true, mirror: "mentor", guard: -1,
    aura: { label: "To make them proud", per: "check", plus: { attack: 1 } },
    hint: "You shaped them. Per ●: +1 with Heart, +1 Persuasion (they listen), −1 Intimidation (menacing your ward shames you). Pressure on them leaves you Guilty." },
  { id: "rival",     label: "Rival",     icon: "fa-chess-knight", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-rival.svg",                   school: "power", hostile: true, guard: 0,
    aura: { label: "Blood up", per: "attack", plus: { init: 1 } },
    hint: "A respected opponent. Per ●: +1 with Pressure, −1 on anything else (pride won't be talked down)." },
  { id: "enemy",     label: "Enemy",     icon: "fa-skull", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-enemy.svg",                    school: "power", hostile: true, cost: "ins", guard: 1,
    aura: { label: "Tunnel vision", per: "damage", plus: { init: 1 }, minus: { save: -1 } },
    hint: "Open hostility. Per ●: +1 with Pressure, −1 on anything else, −1 Insight (they give you nothing to read)." },
  { id: "sworn",     label: "Sworn",     icon: "fa-person-praying", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-sworn.svg",                school: "order", edge: "per", cost: "itm", guilt: true, mirror: "liege", guard: -1,
    aura: { label: "Oathbound", per: "save", plus: { ac: 1 } },
    hint: "You gave them your word. Per ●: +1 with Reason, +1 Persuasion (you appeal to the oath), −1 Intimidation (you don't threaten the one you serve). Pressure on them leaves you Guilty." },
  { id: "liege",     label: "Liege",     icon: "fa-crown", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-liege.svg",               school: "order", edge: "itm", cost: "dec", mirror: "sworn", guard: 0,
    aura: { label: "The oath answers", per: "ac", plus: { save: 1 } },
    hint: "They swore to you. Per ●: +1 with Reason, +1 Intimidation (your word carries weight), −1 Deception (they watch you closely)." },
  { id: "confidant", label: "Confidant", icon: "fa-comment-dots", statusImg: "modules/tsl-social-conflict/icons/glyphs/bond-confidant.svg",             school: "order", edge: "ins", cost: "dec", guilt: true, guard: -1,
    aura: { label: "Shared counsel", per: "check", plus: { save: 1 } },
    hint: "They trust you with what they hide. Per ●: +1 with Reason, +1 Insight (you know their mind), −1 Deception (they'd catch your lie). Turning on them leaves you Guilty." },
];

/**
 * ●● — the bond's ability, once per long rest like everything a bond gives on
 * call (the user, 2026-11-14: «Всі здібності пов'язані на відносинах мають
 * діяти раз на довгий відпочинок, автоматизуй їх перезарядку теж»). Each one
 * does something by itself (`fx`, bond-powers.js) to the one who calls it
 * (`self`) and/or the other one (`partner`):
 *   { adv } / { bonus }  — advantage, or +N, until that one's next roll;
 *   { temp: "prof3" }    — temporary hit points: three times their proficiency bonus;
 *   { clear: true }      — one emotion let go (theirs to pick); with none to let
 *                          go, the gift's other part applies instead.
 */
const BOND_ABILITIES = {
  ally:      { label: "In sync",          text: "You set each other up: +2 on your next roll, and on theirs.",
               fx: { self: { bonus: 2 }, partner: { bonus: 2 } } },
  friend:    { label: "Steady me",        text: "A friend's word steadies you: let one emotion go. Carrying none, you take heart instead: temporary hit points, three times your proficiency bonus.",
               fx: { self: { clear: true, temp: "prof3" } } },
  family:    { label: "Blood answers",    text: "You close ranks: both of you gain temporary hit points, three times your proficiency bonus.",
               fx: { self: { temp: "prof3" }, partner: { temp: "prof3" } } },
  crush:     { label: "Look at me",       text: "With your crush watching: advantage on your next roll.",
               fx: { self: { adv: true } } },
  lover:     { label: "Wordless",         text: "A glance carries a whole sentence between you: your lover has advantage on their next roll.",
               fx: { partner: { adv: true } } },
  mentor:    { label: "Their voice",      text: "You hear what your mentor would say: +2 on your next roll.",
               fx: { self: { bonus: 2 } } },
  protege:   { label: "They emulate you", text: "Show them how it's done: your protégé has advantage on their next roll.",
               fx: { partner: { adv: true } } },
  rival:     { label: "Measure of you",   text: "You've studied each other: +2 on your next roll.",
               fx: { self: { bonus: 2 } } },
  enemy:     { label: "Forewarned",       text: "You are braced for them: temporary hit points, three times your proficiency bonus.",
               fx: { self: { temp: "prof3" } } },
  sworn:     { label: "The oath holds",   text: "You put yourself between your liege and harm: they gain temporary hit points, three times your proficiency bonus.",
               fx: { partner: { temp: "prof3" } } },
  liege:     { label: "By your leave",    text: "Your word carries them: your sworn has +2 on their next roll.",
               fx: { partner: { bonus: 2 } } },
  confidant: { label: "Unburden",         text: "You talk it through with them: let one emotion go.",
               fx: { self: { clear: true } } },
};

/**
 * ●●● — a fully realized bond's signature, once per long rest. `fx` goes on
 * the sheets and ends after that one's next roll (bond-powers.js): `self`,
 * `partner` ({ adv } or { bonus }), or a `choose` between them. Without
 * `fx` it's the GM's to play.
 */
const BOND_SIGNATURES = {
  ally:      { label: "Shoulder to shoulder", text: "You or your ally reroll one failed check or save made for your shared cause, while you stand together (the GM's call)." },
  friend:    { label: "I've got you",         text: "A word at the right moment, from anywhere: when you or your friend fail a roll, it's rolled again (the GM's call)." },
  family:    { label: "Blood shields blood",  text: "Take one hit or effect aimed at family — or they take it for you — halved (the GM's call)." },
  crush:     { label: "For their eyes",       text: "In your crush's presence, on a roll made to impress or protect them: an ordinary success becomes a critical, or a failure a bare success (the GM's call)." },
  lover:     { label: "Something to lose",    text: "When your lover falls or is in danger, act at once — an extra reaction (the GM's call) — and your next roll has advantage.",
               fx: { self: { adv: true } } },
  mentor:    { label: "The old lessons",      text: "The lesson comes back: your proficiency bonus again on your next roll.",
               fx: { self: { bonus: "prof" } } },
  protege:   { label: "Someone is watching",  text: "When your protégé can see you, one action inspires them: advantage on their next roll, and on yours.",
               fx: { self: { adv: true }, partner: { adv: true } } },
  rival:     { label: "Prove it",             text: "When you contest your rival directly, a d20 you've just rolled becomes a 15 (the GM's call)." },
  enemy:     { label: "Personal",             text: "Against this enemy, one blow lands twice as hard: advantage on your next roll — and if it's a strike, its damage doubles (the GM's call).",
               fx: { self: { adv: true } } },
  sworn:     { label: "For the oath",         text: "Act to protect or fulfil your oath to your liege: that roll has advantage and +5.",
               fx: { self: { adv: true, bonus: 5 } } },
  liege:     { label: "By my word",           text: "Call your sworn to act for you: they have advantage on the deed — or you press them: +5 on your next roll.",
               fx: { choose: [{ label: "They act — advantage", partner: { adv: true } }, { label: "I press them — +5", self: { bonus: 5 } }] } },
  confidant: { label: "A word in the dark",   text: "Their counsel: advantage on the next roll where their knowledge bears — or a shared secret becomes a strike: +5 on your next roll.",
               fx: { choose: [{ label: "Their counsel — advantage", self: { adv: true } }, { label: "A secret as a weapon — +5", self: { bonus: 5 } }] } },
};

// Legacy bond ids → their replacement (Indebted → Sworn, Creditor → Liege).
const BOND_TYPE_ALIASES = { indebted: "sworn", creditor: "liege" };

/** What the party may have learned about someone — the Read questions. */
const KNOWN_FACTS = ["desire", "fear", "line", "key", "wall", "price", "audience"];
/** What is theirs, not their nature's: naming the nature doesn't give it away — it comes out in play. */
const PERSONAL_FACTS = ["desire", "fear", "line"];

/**
 * The archetype — how a player character reaches for people: dots spread across the
 * three approaches (kept by the approach's school: power · attention · order),
 * TRIAD_POINT_POOL in all, at most LEANING_MAX in one. Each dot is +1 on a
 * maneuver that comes at someone that way (a lie: the way it's told). Restored
 * on 2026-11-07 (the user: «Наші крапочки архетипів теж» — v3.6 had dropped them).
 */
const TRIAD_POINT_POOL = 4;
const LEANING_MAX = 3;

/**
 * "Are they telling the truth?" — only the GM knows; one click on the card says
 * it, and one of these says what the players saw. By the answer, not by the
 * nature: the way a lie shows would name the nature.
 */
const TRUTH_HINTS = {
  yes: [
    "The words come easily, and in no particular order — the way memory does.",
    "They look at you while they say it, and don't check whether you believe them.",
    "They add a detail that does them no credit.",
    "Asked again, they say it differently — and it's the same thing.",
    "Their hands are still.",
    "They're a little annoyed at being doubted, and then it passes.",
    "They pause to remember, not to choose.",
    "The voice stays where it was before you asked.",
    "They correct themselves on something small that didn't matter.",
    "They say it once and leave it there.",
    "There's no relief in them when you nod.",
    "They answer the question you asked, and not the one beside it.",
    "They'd clearly rather it weren't so.",
    "They stop where they stop knowing: “the rest I didn't see.”",
    "They breathe out and say it plainly.",
    "Others in the room don't look up — nothing in it surprises them.",
    "They wait for your next question instead of guessing it.",
    "The story has loose ends, and they don't hurry to tie them.",
    "They look at the place where it happened, as if it were still there.",
    "It costs them something to say it, and they say it anyway.",
  ],
  no: [
    "The answer comes a heartbeat too early.",
    "It's a good story, with nothing in it you could check.",
    "They repeat your question before they answer it.",
    "They tell it in order, from the first word to the last, like a lesson learned.",
    "Their eyes go to the door, then back to you.",
    "They smile with the mouth alone.",
    "They say “honestly” — nobody had asked for that.",
    "A thumb rubs at a ring, a cuff, the rim of the cup.",
    "They watch your face for how it's landing.",
    "The voice climbs half a tone and stays there.",
    "They answer a question you didn't ask.",
    "Someone behind them looks down at their boots.",
    "They're offended too soon.",
    "There are far more details than anyone remembers.",
    "They swallow before the name.",
    "They step back, half a step, without noticing.",
    "Asked again, they use the very same words.",
    "They turn it into a joke, and don't laugh.",
    "They wrap it up quickly, and offer you a drink.",
    "When you nod, their shoulders come down.",
  ],
  part: [
    "Every word is chosen, and one is missing.",
    "It's true as far as it goes. It stops one step before the end.",
    "They say what happened, and not who was there.",
    "“That's all I can tell you.” Can — not know.",
    "They look relieved when you ask about something else.",
    "The story jumps from evening straight to morning.",
    "They answer honestly, and then add something that turns you aside.",
    "They're careful with one name in particular.",
    "They begin a sentence, and finish a different one.",
    "They glance at someone before going on, as if for leave.",
    "What they say is so. How they say it asks you to stop there.",
    "They say “we” all the way through, and once “I”.",
    "They tell you the price, and not what was bought.",
    "They wait for you to ask the next question — and are glad when you don't.",
    "A half-truth sits in them like a stone in a shoe.",
    "They nod along to your guess a little too willingly.",
    "They stress the part that's true.",
    "They don't lie. They count on your not noticing the gap.",
    "“As far as I know,” they say — and they know further.",
    "They've told you the smaller of two secrets.",
  ],
};

class SocialArchetypeManager {
  static getFlagScope() { return SOCIAL_FENCING_SCOPE; }
  static getFlagKey()   { return "socialFencing"; }

  static getActorData(actor) {
    return actor?.getFlag?.(SOCIAL_FENCING_SCOPE, "socialFencing") ?? {};
  }

  static async setActorData(actor, data) {
    if (!actor) return;
    const current = SocialArchetypeManager.getActorData(actor);
    await actor.setFlag(SOCIAL_FENCING_SCOPE, "socialFencing",
      foundry.utils.mergeObject(current, data, { inplace: false }));
  }

  static getArchetypeById(id) {
    return SOCIAL_ARCHETYPES.find(a => a.id === id) ?? null;
  }

  /**
   * Their nature — the one the GM chose, or else the one they were born with:
   * by their id, so every client sees the same with nothing written. Until 3.26
   * an NPC nobody had set up had none, and a Read that hit told the players
   * nothing at all (the user, 2026-12-27: «якщо інсайтити коли в графах пусто
   * то воно нічого не відкриває»; ten NPCs of thirteen in their world had none).
   */
  static getArchetype(actor) {
    return SocialArchetypeManager.getArchetypeById(SocialArchetypeManager.getActorData(actor).archetypeId)
      ?? SocialArchetypeManager.bornNature(actor);
  }

  /** Did the GM choose this nature (or is it the one that fell to them)? */
  static natureChosen(actor) {
    return !!SocialArchetypeManager.getArchetypeById(SocialArchetypeManager.getActorData(actor).archetypeId);
  }

  /** The nature that falls to an NPC nobody chose one for. Player characters have none. */
  static bornNature(actor) {
    if (!actor?.id || SocialArchetypeManager.isPC(actor)) return null;
    let h = 0;
    for (const ch of String(actor.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return SOCIAL_ARCHETYPES[h % SOCIAL_ARCHETYPES.length];
  }

  /** What witnesses do to an ask: +2 it goes easier, −2 harder, 0 nothing. */
  static audienceOf(actor) {
    return SocialArchetypeManager.getArchetype(actor)?.audience ?? 0;
  }

  static async setArchetype(actor, archetypeId) {
    const archetype = SocialArchetypeManager.getArchetypeById(archetypeId);
    if (!actor || !archetype) return null;
    await SocialArchetypeManager.setActorData(actor, { archetypeId: archetype.id });
    return archetype;
  }

  /**
   * The GM gives them another nature: a new secret. It's un-named, and what the
   * party learned of the old one goes — what works on them, the price, the
   * witnesses, the signs, the guess. What they themselves want, fear and won't
   * do is theirs whatever the nature. (Until 3.27 nothing went: an empty
   * `known` merges into the old one, so the new nature stood there known.)
   */
  static async changeNature(actor, archetypeId) {
    if (!actor) return;
    await SocialArchetypeManager.setActorData(actor, { archetypeId: archetypeId || null, revealed: false, signs: [], guess: null,
      known: Object.fromEntries(KNOWN_FACTS.filter(f => !PERSONAL_FACTS.includes(f)).map(f => [f, false])) });
  }

  /** The archetype is NAMED to the table — players see the whole card. */
  static isRevealed(actor) {
    return !!SocialArchetypeManager.getActorData(actor).revealed;
  }

  static async setRevealed(actor, revealed) {
    if (!actor) return;
    await SocialArchetypeManager.setActorData(actor, { revealed: !!revealed });
  }

  /**
   * What the party has learned about this person — one flag per Read
   * question (desire, fear, line, key, wall, price, audience). Shared by everyone at the
   * table and kept for good: knowledge of a person is campaign-long. A named nature opens its card
   * (key, wall, price, witnesses) — but what they themselves want, fear and won't do is
   * theirs, not their nature's: it still has to come out in play (the user, 2026-11-10: «страх… треба
   * показувати відіграшем»).
   */
  static getKnown(actor) {
    const k = SocialArchetypeManager.getActorData(actor).known ?? {};
    const named = SocialArchetypeManager.isRevealed(actor);
    return Object.fromEntries(KNOWN_FACTS.map(f => [f, (named && !PERSONAL_FACTS.includes(f)) || !!k[f]]));
  }

  static async setKnown(actor, patch = {}) {
    if (!actor) return;
    const cur = SocialArchetypeManager.getActorData(actor).known ?? {};
    await SocialArchetypeManager.setActorData(actor, { known: { ...cur, ...patch } });
  }

  static getCharacterNotes(actor) {
    const data = SocialArchetypeManager.getActorData(actor);
    return {
      archetypeId: data.archetypeId || null,
      intent: data.intent || "",
      notes: data.notes || "",
      title: data.title || "",   // a few words under their name on the relationship map
      triad: {
        power:     data.triad?.power     ?? 0,
        attention: data.triad?.attention ?? 0,
        order:     data.triad?.order     ?? 0,
      },
      points: Object.fromEntries(PROFILE_POINTS.map(p => [p.id, data.points?.[p.id] ?? ""])),
    };
  }

  /**
   * Which triad sharpens which everyday checks on the SHEET (v1.8–v2's "Social
   * Leanings" effect): +1 a dot, on every check with that skill — a social
   * maneuver that rolls it too. Only the four social checks, the skills of the
   * four buttons (the user, 2026-11-15: «крапки архетипів посилюють все крім
   * звичайного переконання»; no skill beyond them): v1.8's three, each triad
   * one more. A will to dominate makes threats and tricks land; living through
   * people teaches you to read them and move them; a cool head controls what
   * others get to know, and argues them round. A skill two triads share adds
   * the dots of both, up to LEANING_MAX.
   */
  static get TRIAD_SKILLS() {
    return { power: { keys: ["itm", "dec"] }, attention: { keys: ["ins", "per"] }, order: { keys: ["dec", "per"] } };
  }

  /** What a character's dots put on their sheet: { skillKey: +n }, each capped at LEANING_MAX. */
  static leaningSheet(triad = {}) {
    const out = {};
    for (const [t, m] of Object.entries(SocialArchetypeManager.TRIAD_SKILLS)) {
      const dots = Math.min(LEANING_MAX, triad[t] ?? 0);
      if (dots) for (const k of m.keys) out[k] = Math.min(LEANING_MAX, (out[k] ?? 0) + dots);
    }
    return out;
  }

  /** The triad a character leans into: a lead of 2+ dots over the others — or null (split, or none yet). */
  static rulingTriad(actor) {
    const t = SocialArchetypeManager.getCharacterNotes(actor).triad;
    const entries = Object.entries(t).sort((a, b) => (b[1] || 0) - (a[1] || 0));
    const [top, next] = entries;
    return top && (top[1] || 0) >= 2 && (top[1] || 0) > (next?.[1] || 0) ? top[0] : null;
  }

  /** What the Leanings effect on this sheet adds to a skill (the effect keeps it in its flag). */
  static leanSkillBonus(actor, skillKey) {
    const eff = (actor?.effects ?? []).find(e => !e.disabled && e.flags?.[SOCIAL_FENCING_SCOPE]?.triadBonus);
    return eff?.flags[SOCIAL_FENCING_SCOPE].triadBonus.sheet?.[skillKey] ?? 0;
  }

  /**
   * +n on every check with a skill, in the system's own key. a5e reads
   * `system.skills.<k>.bonuses.check` nowhere (it did nothing there until
   * 3.24): a skill bonus is a record, through its CUSTOM key.
   */
  static _leanChange(skillKey, n) {
    if (game.system?.id !== "a5e") return { key: `system.skills.${skillKey}.bonuses.check`, mode: 2, value: `+${n}`, priority: 20 };
    return { key: "flags.a5e.effects.bonuses.skills", mode: 0, priority: 20,
      value: JSON.stringify({ label: _t("Archetype"), formula: `${n}`, default: true, img: "icons/svg/upgrade.svg",
        context: { skills: [skillKey], passiveOnly: false, requiresProficiency: false } }) };
  }

  /**
   * Keep the one "Archetype" effect on a character's sheet in step with their
   * dots: +1 a dot to the social checks of each triad (TRIAD_SKILLS). Removed
   * when there are no dots. The owner or the GM writes it.
   */
  static async syncLeaningEffect(actor) {
    if (!actor || !SocialArchetypeManager.isPC(actor) || !(game.user?.isGM || actor.isOwner)) return;
    const triad = SocialArchetypeManager.getCharacterNotes(actor).triad;
    const changes = [], lines = [];
    const sheet = SocialArchetypeManager.leaningSheet(triad);
    for (const [k, n] of Object.entries(sheet)) {
      changes.push(SocialArchetypeManager._leanChange(k, n));
      lines.push(`+${n} ${SKILL_LABELS[k] ?? k}`);
    }
    const old = (actor.effects ?? []).filter(e => e.flags?.[SOCIAL_FENCING_SCOPE]?.triadBonus);
    // Compared by what the flag says was written — v14 reshapes `changes`, so they're never read back.
    const sig = `${game.system?.id}|v2|${Object.entries(sheet).map(([k, n]) => `${k}${n}`).sort().join(",")}`;
    if (old.length === 1 && changes.length && old[0].flags[SOCIAL_FENCING_SCOPE].triadBonus.sig === sig) return;
    if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old.map(e => e.id));
    if (!changes.length) return;
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: _t("Archetype"), img: "icons/svg/upgrade.svg", origin: `module.${SOCIAL_FENCING_SCOPE}`, disabled: false, changes,
      description: _t("Your archetype sharpens everyday checks: {list} — on every check with that skill, social maneuvers too.", { list: lines.join(", ") }),
      flags: { [SOCIAL_FENCING_SCOPE]: { triadBonus: { sig, sheet } } },
    }]);
  }

  /**
   * What a character's Leanings do to a maneuver of this approach: +1 a dot —
   * or −1 on a way with no dots while they lean elsewhere (foreign ground, as
   * before). 0 for NPCs and for a character with no dots yet.
   */
  static leaningMod(actor, approachId) {
    if (!SocialArchetypeManager.isPC(actor) || !approachId) return 0;
    const dots = SocialArchetypeManager.leaningDots(actor, approachId);
    if (dots) return dots;
    const total = Object.values(SocialArchetypeManager.getCharacterNotes(actor).triad).reduce((sum, v) => sum + (v || 0), 0);
    return total > 0 ? -1 : 0;
  }

  /** A character's Leaning in an approach: its dots (0–3). NPCs have natures, not Leanings. */
  static leaningDots(actor, approachId) {
    if (!SocialArchetypeManager.isPC(actor)) return 0;
    const school = APPROACHES[approachId]?.school;
    return school ? Math.max(0, Math.min(LEANING_MAX, SocialArchetypeManager.getCharacterNotes(actor).triad[school] ?? 0)) : 0;
  }

  /**
   * Set a Leaning: `value` dots in that school. Clicking the dot it already
   * has takes one off. Refused (false) past the pool — lower another first.
   */
  static async setLeaning(actor, school, value) {
    if (!actor || !["power", "attention", "order"].includes(school)) return false;
    const triad = SocialArchetypeManager.getCharacterNotes(actor).triad;
    const cur = triad[school] ?? 0;
    let next = Math.max(0, Math.min(LEANING_MAX, value | 0));
    if (next === cur) next = cur - 1;
    const others = Object.entries(triad).reduce((sum, [k, v]) => sum + (k === school ? 0 : (v || 0)), 0);
    if (next > cur && others + next > TRIAD_POINT_POOL) return false;
    await SocialArchetypeManager.setActorData(actor, { triad: { ...triad, [school]: Math.max(0, next) } });
    await SocialArchetypeManager.syncLeaningEffect(actor);
    return true;
  }

  /**
   * A player character: a "character" actor (dnd5e / a5e), or anything a player
   * owns. The type matters when the GM plays alone — nobody owns the characters.
   */
  static isPC(actor) {
    return !!actor && (actor.type === "character" || !!actor.hasPlayerOwner);
  }

  static getArchetypeOptions() {
    return SOCIAL_ARCHETYPES.map(a => ({ id: a.id, label: a.label, triad: a.triad }));
  }

  static getBondType(id) {
    const resolved = BOND_TYPE_ALIASES[id] ?? id;
    return BOND_TYPES.find(t => t.id === resolved) ?? BOND_TYPES[0];
  }

  /** The type the OTHER side of the same relationship holds. */
  static getBondMirror(id) {
    return SocialArchetypeManager.getBondType(id).mirror ?? SocialArchetypeManager.getBondType(id).id;
  }

  /** ●● — the ability a bond type opens, or null (Stranger). */
  static getBondAbility(typeId) {
    return BOND_ABILITIES[SocialArchetypeManager.getBondType(typeId).id] ?? null;
  }

  /** ●●● — the signature a bond type grants once per long rest, or null (Stranger). */
  static getBondSignature(typeId) {
    return BOND_SIGNATURES[SocialArchetypeManager.getBondType(typeId).id] ?? null;
  }

  /** The approach a bond type feeds (+● against that person), or null. */
  static bondApproach(typeId) {
    const school = SocialArchetypeManager.getBondType(typeId).school;
    return APPROACH_ORDER.find(a => APPROACHES[a].school === school) ?? null;
  }

  /** A veiled line of how this nature visibly gives way (the key landing). */
  static pickReaction(archId) {
    const pool = ARCHETYPE_REACTIONS[archId];
    return pool?.length ? _t(pool[Math.floor(Math.random() * pool.length)]) : null;
  }

  /**
   * A veiled observation about this nature: what a Read that hits also notices
   * (as in v1–v2; lost in the v3.0 rebuild, back on 2026-11-14). Evidence, never
   * the name — under a mask it is the TRUE nature that shows.
   */
  static pickTell(archId) {
    const key = SocialArchetypeManager.pickTellKey(archId);
    return key ? _t(key) : null;
  }

  /** The same, as the English line itself (the key each client reads in its own language) — one the party hasn't noticed yet, while any is left. */
  static pickTellKey(archId, seen = []) {
    const pool = ARCHETYPE_TELLS[archId] ?? [];
    const fresh = pool.filter(l => !seen.includes(l));
    const from = fresh.length ? fresh : pool;
    return from.length ? from[Math.floor(Math.random() * from.length)] : null;
  }

  // ── The deduction loop (v1.7–v2: tells → a guess → hints; lost in v3.0, back on 2026-11-14) ──
  // The user: «ти прибрав підказки архетипу зовсім і купу наших варіантів тексту на нього».
  // A Read notices SIGNS of their nature (never its name); the party keeps them, puts
  // forward a GUESS, and the form's marks and odds follow that guess — a theory — until
  // the dice or the talk prove it. The roll always follows the truth.

  /** How many signs the party keeps about one person (the newest). */
  static SIGNS_KEPT = 12;

  /** What the party has noticed about them: lines of ARCHETYPE_TELLS (English keys), oldest first. */
  static getSigns(actor) {
    const s = SocialArchetypeManager.getActorData(actor).signs;
    return Array.isArray(s) ? s.filter(x => typeof x === "string" && SocialArchetypeManager._signLines().has(x)) : [];
  }

  /** Every line a sign can be: the forty of each nature, the standard hints, and how a rolled fact shows. */
  static _signLines() {
    return SocialArchetypeManager._signSet ??= new Set([
      ...Object.values(ARCHETYPE_TELLS).flat(),
      ...Object.values(READ_HINTS).flatMap(h => Object.values(h).flat()),
      ...Object.values(DOSSIER_TABLES).flatMap(t => Object.values(t).flat()).filter(Array.isArray).map(e => e[1]),
    ]);
  }

  /** The party notices one more (GM). False when they had it already. */
  static async addSign(actor, line) {
    if (!actor || !line) return false;
    const have = SocialArchetypeManager.getSigns(actor);
    if (have.includes(line)) return false;
    await SocialArchetypeManager.setActorData(actor, { signs: [...have, line].slice(-SocialArchetypeManager.SIGNS_KEPT) });
    return true;
  }

  static async removeSign(actor, line) {
    const have = SocialArchetypeManager.getSigns(actor);
    if (!have.includes(line)) return false;
    await SocialArchetypeManager.setActorData(actor, { signs: have.filter(x => x !== line) });
    return true;
  }

  /** The party's working guess at their nature — null when there's none, or once the nature is named. */
  static getGuess(actor) {
    if (SocialArchetypeManager.isRevealed(actor)) return null;
    return SocialArchetypeManager.getArchetypeById(SocialArchetypeManager.getActorData(actor).guess);
  }

  static async setGuess(actor, id) {
    await SocialArchetypeManager.setActorData(actor, { guess: SocialArchetypeManager.getArchetypeById(id) ? id : null });
  }

  // ── On their guard (a Question that missed) ─────────────────────────────────

  /** Are they on their guard against this character? (+2 to the DC of that one's next roll against them.) */
  static isWary(npc, pcId) {
    const w = SocialArchetypeManager.getActorData(npc).wary;
    return Array.isArray(w) && w.includes(pcId);
  }

  /** Put them on their guard against a character, or let it drop (GM). */
  static async setWary(npc, pcId, on) {
    if (!npc || !pcId) return;
    const cur = SocialArchetypeManager.getActorData(npc).wary;
    const list = Array.isArray(cur) ? cur.filter(id => id !== pcId) : [];
    if (on) list.push(pcId);
    if (!on && !(Array.isArray(cur) && cur.includes(pcId))) return;
    await SocialArchetypeManager.setActorData(npc, { wary: list });
  }

  // ── Standard hints (the user, 2026-11-14: «по 20 стандартних фраз-підказок на наш інсайт
  //    на випадок якщо в чаршиті пусто, щоб гравцям було від чого відштовхуватися») ──

  /** What the dossier says of a fact — Desire, Fear, the Line, the Agenda, the Manner — the GM's own words or a rolled line; "" when it's empty. */
  static ownFact(actor, fact) {
    const n = SocialArchetypeManager.getCharacterNotes(actor);
    return (fact === "intent" ? n.intent : n.points?.[fact]) || "";
  }

  /**
   * A standard hint for one Read question about this nature — a line of
   * READ_HINTS (its English key), one the party hasn't seen while any is left.
   * Null when the nature has none for it.
   */
  static pickHintKey(archId, fact, seen = []) {
    return SocialArchetypeManager._pickFresh((typeof READ_HINTS !== "undefined" ? READ_HINTS[archId]?.[fact] : null) ?? [], seen);
  }

  /**
   * What the players may be trying to find out about them, for the GM to show a
   * hint on (the user, 2026-12-28: «чому це випадкові підказки? хай гравець сам
   * обирає що саме?» — three at random were an hour old): who they are, and
   * every question of a Read the party has no answer to yet.
   */
  static hintTopics(actor) {
    if (!SocialArchetypeManager.getArchetype(actor)) return [];
    const known = SocialArchetypeManager.getKnown(actor);
    return [...(SocialArchetypeManager.isRevealed(actor) ? [] : ["sign"]), "intent", ...READ_ORDER.filter(q => !known[q])];
  }

  /**
   * A line to show the players on one topic ("sign" or a Read's question): its
   * English key. A fact off the dossier's dice has its own — how THAT shows,
   * the only one ({ line }). What the GM wrote in their own words has none: a
   * standard line could contradict it ({ own: true }). For anything else, one
   * of the standard lines the party hasn't seen ({ line, more: true }): `keep` —
   * the one on offer stays; `not` — any but this one.
   */
  static hintFor(actor, topic, { keep = null, not = null } = {}) {
    const arch = SocialArchetypeManager.getArchetype(actor);
    if (!arch || !topic) return { line: null };
    if (topic !== "sign" && SocialArchetypeManager.ownFact(actor, topic)) {
      const tell = SocialArchetypeManager.tellOf(actor, topic);
      return tell ? { line: tell } : { line: null, own: true };
    }
    const seen = SocialArchetypeManager.getSigns(actor);
    const pool = (topic === "sign" ? ARCHETYPE_TELLS[arch.id] : READ_HINTS[arch.id]?.[topic]) ?? [];
    const line = keep && pool.includes(keep) && !seen.includes(keep) ? keep : SocialArchetypeManager._pickFresh(pool, [...seen, not]);
    return { line, more: true };
  }

  // ── The dossier's dice (the user, 2026-12-28: «мені треба багато випадкових для страху,
  //    бажання, манер, адженди, лінії. для всього») ──

  /** An entry of DOSSIER_TABLES as { text, tell } — English keys; a Manner has no tell. */
  static _entry(raw) { return Array.isArray(raw) ? { text: raw[0], tell: raw[1] } : { text: raw, tell: "" }; }

  /**
   * The table entry these words are — in English or as translated; null for
   * anything else. The dossier keeps plain words in the GM's language, so this
   * tells a rolled line from the GM's own: change a letter, and it's theirs.
   */
  static tableEntry(text) {
    if (!SocialArchetypeManager._tableIndex) {
      const index = SocialArchetypeManager._tableIndex = new Map();
      for (const pools of Object.values(DOSSIER_TABLES)) for (const raw of Object.values(pools).flat()) {
        const e = SocialArchetypeManager._entry(raw);
        index.set(e.text, e);
        const uk = typeof TSL_UK !== "undefined" ? TSL_UK[e.text] : null;
        if (uk) index.set(uk, e);
      }
    }
    return SocialArchetypeManager._tableIndex.get(String(text ?? "").trim()) ?? null;
  }

  /** How a rolled fact of theirs shows from outside (an English key) — "" for the GM's own words, an empty field, a Manner. */
  static tellOf(actor, fact) { return SocialArchetypeManager.tableEntry(SocialArchetypeManager.ownFact(actor, fact))?.tell ?? ""; }

  /** How many lines the dice have for a field of theirs: anyone's, and their nature's own. */
  static tableSize(actor, fact) {
    const pools = DOSSIER_TABLES[fact] ?? {};
    return (pools.any?.length ?? 0) + (pools[SocialArchetypeManager.getArchetype(actor)?.id]?.length ?? 0);
  }

  /**
   * One at random for a field of their dossier: half the time a line of their
   * nature's own, half the time one that fits anyone — never one that somebody
   * in this world already has, while there's another.
   */
  static rollFact(actor, fact) {
    const pools = DOSSIER_TABLES[fact];
    if (!pools) return null;
    const taken = new Set();
    for (const a of game.actors?.contents ?? [...(game.actors ?? [])]) {
      const e = SocialArchetypeManager.tableEntry(SocialArchetypeManager.ownFact(a, fact));
      if (e) taken.add(e.text);
    }
    const lists = [pools[SocialArchetypeManager.getArchetype(actor)?.id] ?? [], pools.any].map(l => l.map(SocialArchetypeManager._entry));
    if (Math.random() < 0.5) lists.reverse();
    const pool = lists.map(l => l.filter(e => !taken.has(e.text))).find(l => l.length) ?? lists.flat();
    return pool[Math.floor(Math.random() * pool.length)] ?? null;
  }

  /**
   * What "at random" may fill in their dossier: the fields left empty — or,
   * with none empty, every rolled one, anew (`anew`). The GM's own words stay,
   * and so does whatever the party already knows.
   */
  static dossierGaps(actor) {
    const known = SocialArchetypeManager.getKnown(actor);
    const own = (f) => SocialArchetypeManager.ownFact(actor, f);
    const open = DOSSIER_ORDER.filter(f => !known[f]);
    const empty = open.filter(f => !own(f));
    return empty.length ? { facts: empty, anew: false } : { facts: open.filter(f => SocialArchetypeManager.tableEntry(own(f))), anew: true };
  }

  /**
   * Roll these fields of their dossier (GM) — all of them in one write. What the
   * party knew of one that changes was the old answer: the new one is hidden.
   */
  static async rollDossier(actor, facts = SocialArchetypeManager.dossierGaps(actor).facts) {
    if (!game.user.isGM || !actor) return false;
    const now = SocialArchetypeManager.getKnown(actor);
    const patch = {}, points = {}, known = {};
    for (const f of facts) {
      const e = SocialArchetypeManager.rollFact(actor, f);
      if (!e) continue;
      if (f === "intent") patch.intent = _t(e.text); else points[f] = _t(e.text);
      if (now[f]) known[f] = false;
    }
    if (Object.keys(points).length) patch.points = points;
    if (Object.keys(known).length) patch.known = known;
    if (!Object.keys(patch).length) return false;
    await SocialArchetypeManager.setActorData(actor, patch);
    return true;
  }

  /** What the players see once the GM has said whether it's true ("yes" | "no" | "part") — a line of TRUTH_HINTS. */
  static pickTruthKey(answer, seen = []) { return SocialArchetypeManager._pickFresh(TRUTH_HINTS[answer] ?? [], seen); }

  static _pickFresh(pool, seen) {
    const fresh = pool.filter(l => !seen.includes(l));
    const from = fresh.length ? fresh : pool;
    return from.length ? from[Math.floor(Math.random() * from.length)] : null;
  }
}
