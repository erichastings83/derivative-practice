function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function getStoredInt(key, defaultVal) {
    try {
        let v = parseInt(localStorage.getItem(key) || defaultVal, 10);
        return isNaN(v) ? parseInt(defaultVal, 10) : v;
    } catch(e) {
        return parseInt(defaultVal, 10);
    }
}

function safeSetItem(key, val) {
    try { localStorage.setItem(key, val); } catch(e) {}
}

const VALID_MODES = ['practice', 'quiz', 'career', 'timeAttack', 'ruleIdentification'];
const VALID_DIFFS = ['easy', 'medium', 'hard', 'very hard'];
const VALID_RULES = ['basic', 'product', 'quotient', 'chain', 'combined'];

const state = {
    rules: { basic: true, product: true, quotient: true, chain: true, combined: true },
    modeRules: {
        practice: { basic: true, product: true, quotient: true, chain: true, combined: true },
        quiz: { basic: true, product: true, quotient: true, chain: true, combined: true },
        career: { basic: true, product: false, quotient: false, chain: false, combined: false },
        timeAttack: { basic: true, product: true, quotient: true, chain: true, combined: true },
        ruleIdentification: { basic: true, product: true, quotient: true, chain: true, combined: true }
    },
    _difficulty: 'easy',
    difficulties: { easy: true, medium: false, hard: false, 'very hard': false },
    diffError: '',
    get difficulty() {
        const active = VALID_DIFFS.filter(d => this.difficulties[d]);
        return active[0] || this._difficulty || 'easy';
    },
    set difficulty(val) {
        if (VALID_DIFFS.includes(val)) {
            this._difficulty = val;
            for (const d of VALID_DIFFS) this.difficulties[d] = (d === val);
        }
    },
    mode: 'practice',
    gameOver: false,
    timeUp: false,
    timeAttackReady: false,
    roundMaxStreak: 0,
    missedProblems: [],
    recentExprs: [],
    recentShapes: [],
    timeLeft: 0,
    deadline: 0,
    warnedLowTime: false,
    practiceTimeLimit: 0,
    practiceTimeLimitMins: 0,
    timerActive: false,
    timerError: '',
    ruleError: '',
    pendingSettingsNote: '',
    problem: null,
    score: 0,
    streak: 0,
    attemptsOnCurrent: 0,
    firstAttemptCorrect: 0,
    totalSolved: 0,
    scoredCurrentProblem: false,
    highScore: getStoredInt('calc_highScore', '0'),
    maxStreak: getStoredInt('calc_maxStreak', '0'),
    taHighScore: getStoredInt('calc_taHighScore', '0'),
    quizHighScore: getStoredInt('calc_quizHighScore', '0'),
    careerHighScore: getStoredInt('calc_careerHighScore', '0'),
    tidHighScore: getStoredInt('calc_tidHighScore', '0'),
    xp: getStoredInt('calc_xp', '0'),
    level: getStoredInt('calc_level', '1'),
    feedbackText: '',
    feedbackClass: '',
    waitingForNext: false,
    isNewProblem: true,
    stepsRevealed: 0,
    prevStepsRevealed: 0,
    solutionRevealed: false,
    focusTarget: null,
    selectedRule: null,
    selectedQuizOption: null,
    currentInput: '',
    lastSubmitTime: 0
};

const RULE_REQS = { basic: 1, product: 2, quotient: 4, chain: 6, combined: 8 };
const RULE_LABELS = {
    basic: 'Basic',
    product: 'Product Rule',
    quotient: 'Quotient Rule',
    chain: 'Chain Rule',
    combined: 'Combined Rules'
};
const MODE_DESCRIPTIONS = {
    practice: 'Untimed free play with hints, step-by-step solutions, and an optional personal timer.',
    quiz: 'Multiple-choice practice (options A–D plus "None of the above") using keyboard shortcuts 1–5 or A–E.',
    career: 'Earn XP and level up to unlock advanced derivative rules and harder difficulty tiers.',
    timeAttack: 'Race the clock: start with 2 minutes, earn bonus time for correct answers, and review misses at the end.',
    ruleIdentification: 'Pick the best rule for the whole problem. Choose Basic, Product, Quotient, or Chain when that single rule handles it; choose Combined Rules whenever you need two or more of Product, Quotient, and Chain together (e.g., a product whose factor also needs the Chain Rule).'
};
const TA_START_SECONDS = 120;
const TIME_ATTACK_BONUS = {
    'easy': 30,
    'medium': 45,
    'hard': 60,
    'very hard': 75
};

function getXpForLevel(lvl) {
    return lvl * 100;
}

function getSelectedDifficulties() {
    const diffReqs = { easy: 1, medium: 3, hard: 5, 'very hard': 8 };
    const active = VALID_DIFFS.filter(d => state.difficulties[d] && (state.mode !== 'career' || state.level >= (diffReqs[d] || 1)));
    return active.length > 0 ? active : ['easy'];
}

function announceStatus(msg) {
    const el = document.getElementById('sr-status');
    if (!el) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = msg; }, 20);
}

function getModeBest() {
    if (state.mode === 'timeAttack') return state.taHighScore;
    if (state.mode === 'quiz') return state.quizHighScore;
    if (state.mode === 'career') return state.careerHighScore;
    if (state.mode === 'ruleIdentification') return state.tidHighScore;
    return state.highScore;
}

function saveSettings() {
    try {
        safeSetItem('calc_settings_v1', JSON.stringify({
            mode: state.mode,
            difficulty: state.difficulty,
            difficulties: state.difficulties,
            modeRules: state.modeRules
        }));
    } catch (e) { }
}

function loadSettings() {
    try {
        const raw = localStorage.getItem('calc_settings_v1');
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return;
        if (VALID_MODES.includes(parsed.mode)) state.mode = parsed.mode;
        if (parsed.difficulties && typeof parsed.difficulties === 'object') {
            for (const d of VALID_DIFFS) state.difficulties[d] = Boolean(parsed.difficulties[d]);
            if (!VALID_DIFFS.some(d => state.difficulties[d])) state.difficulties.easy = true;
        } else if (VALID_DIFFS.includes(parsed.difficulty)) {
            state.difficulty = parsed.difficulty;
        }
        if (parsed.modeRules && typeof parsed.modeRules === 'object') {
            for (const m of VALID_MODES) {
                const mr = parsed.modeRules[m];
                if (mr && typeof mr === 'object') {
                    const cleaned = {};
                    for (const r of VALID_RULES) {
                        cleaned[r] = typeof mr[r] === 'boolean' ? mr[r] : state.modeRules[m][r];
                    }
                    if (m === 'career') {
                        for (const r of VALID_RULES) {
                            if (state.level < (RULE_REQS[r] || 1)) cleaned[r] = false;
                        }
                    }
                    if (!Object.values(cleaned).some(Boolean)) cleaned.basic = true;
                    state.modeRules[m] = cleaned;
                }
            }
        }
        state.rules = { ...state.modeRules[state.mode] };
        if (state.mode === 'career') {
            const diffReqs = { easy: 1, medium: 3, hard: 5, 'very hard': 8 };
            for (const d of VALID_DIFFS) {
                if (state.level < (diffReqs[d] || 1)) state.difficulties[d] = false;
            }
            if (!VALID_DIFFS.some(d => state.difficulties[d])) state.difficulties.easy = true;
        }
    } catch (e) { }
}

function saveStats() {
    if (state.mode === 'timeAttack' && state.score > state.taHighScore) state.taHighScore = state.score;
    else if (state.mode === 'quiz' && state.score > state.quizHighScore) state.quizHighScore = state.score;
    else if (state.mode === 'career' && state.score > state.careerHighScore) state.careerHighScore = state.score;
    else if (state.mode === 'ruleIdentification' && state.score > state.tidHighScore) state.tidHighScore = state.score;
    if (state.mode !== 'timeAttack' && state.score > state.highScore) state.highScore = state.score;

    if (state.streak > state.maxStreak) state.maxStreak = state.streak;

    safeSetItem('calc_highScore', state.highScore);
    safeSetItem('calc_taHighScore', state.taHighScore);
    safeSetItem('calc_quizHighScore', state.quizHighScore);
    safeSetItem('calc_careerHighScore', state.careerHighScore);
    safeSetItem('calc_tidHighScore', state.tidHighScore);
    safeSetItem('calc_maxStreak', state.maxStreak);
    safeSetItem('calc_xp', state.xp);
    safeSetItem('calc_level', state.level);
}

let timerIntervalId = null;

// Math Utilities
const rnd = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const rnz = (min, max) => {
    let v = rnd(min, max);
    let attempts = 0;
    while (v === 0 && attempts++ < 100) v = rnd(min, max);
    return v;
};
const abs = Math.abs;

// Generate random variables
const getVar = () => {
    const vars = ['x', 't', 'y', 'w'];
    return vars[rnd(0, vars.length - 1)];
};

// Generate random function notation
const getNotation = (v) => {
    let notations = [
        { type: 'f', str: `f(${v})`, derivStr: `f'(${v})` },
        { type: 'g', str: `g(${v})`, derivStr: `g'(${v})` },
        { type: 'h', str: `h(${v})`, derivStr: `h'(${v})` },
        { type: 'y', str: `y`, derivStr: `\\frac{dy}{d${v}}` },
        { type: 'd', str: `\\frac{d}{d${v}}`, derivStr: null }
    ];
    if (v === 'y') {
        notations = notations.filter(n => n.type !== 'y');
    }
    return notations[rnd(0, notations.length - 1)];
};

// Structural Parts Logic for Simplification
const gcd = (a, b) => b === 0 ? a : gcd(b, a % b);

function createPart(num, den, tex, factors = null) {
    if (num === 0) return { num: 0, den: 1, tex: '', factors: [] };
    let g = gcd(abs(num), abs(den));
    let n = num / g;
    let d = den / g;
    if (d < 0) { n = -n; d = -d; }
    return { num: n, den: d, tex, factors: factors || (tex ? [tex] : []) };
}

function multiplyParts(partsA, partsB) {
    const res = [];
    for (let a of partsA) {
        for (let b of partsB) {
            if (a.num === 0 || b.num === 0) continue;
            let n = a.num * b.num;
            let d = a.den * b.den;
            
            let combinedFactors = [...a.factors, ...b.factors];
            
            // Reduce power functions
            let varPowers = {};
            let newFactors = [];
            
            for (let f of combinedFactors) {
                let mVar = f.match(/^[xtyw]$/);
                if (mVar) {
                    varPowers[f] = fracAdd(varPowers[f] || {n:0, d:1}, {n:1, d:1});
                    continue;
                }
                
                let mPower = f.match(/^([xtyw])\^([0-9]+)$/);
                if (mPower) {
                    varPowers[mPower[1]] = fracAdd(varPowers[mPower[1]] || {n:0, d:1}, {n:parseInt(mPower[2]), d:1});
                    continue;
                }
                
                let mPowerBrace = f.match(/^([xtyw])\^\{([0-9-]+)\}$/);
                if (mPowerBrace) {
                    varPowers[mPowerBrace[1]] = fracAdd(varPowers[mPowerBrace[1]] || {n:0, d:1}, {n:parseInt(mPowerBrace[2]), d:1});
                    continue;
                }
                
                let mFrac = f.match(/^\\frac\{1\}\{([xtyw])\}$/);
                if (mFrac) {
                    varPowers[mFrac[1]] = fracSub(varPowers[mFrac[1]] || {n:0, d:1}, {n:1, d:1});
                    continue;
                }
                
                let mPowerFrac = f.match(/^([xtyw])\^\{\\frac\{([0-9-]+)\}\{([0-9]+)\}\}$/);
                if (mPowerFrac) {
                    varPowers[mPowerFrac[1]] = fracAdd(varPowers[mPowerFrac[1]] || {n:0, d:1}, {n:parseInt(mPowerFrac[2]), d:parseInt(mPowerFrac[3])});
                    continue;
                }
                
                let mPowerFracBot = f.match(/^\\frac\{1\}\{([xtyw])\^\{\\frac\{([0-9-]+)\}\{([0-9]+)\}\}\}$/);
                if (mPowerFracBot) {
                    varPowers[mPowerFracBot[1]] = fracSub(varPowers[mPowerFracBot[1]] || {n:0, d:1}, {n:parseInt(mPowerFracBot[2]), d:parseInt(mPowerFracBot[3])});
                    continue;
                }
                
                newFactors.push(f);
            }
            
            for (let v in varPowers) {
                let k = varPowers[v];
                if (k.n === 0) continue;
                let kStr = fracToStr(k);
                let tex = formatPolyPower(kStr, v);
                if (tex) newFactors.push(tex);
            }
            
            combinedFactors = newFactors;
            
            combinedFactors.sort((f1, f2) => {
                const getRank = (f) => {
                    if (/^[xtyw]/.test(f) || /^\\frac\{1\}\{[xtyw]/.test(f)) return 1;
                    return 5;
                };
                return getRank(f1) - getRank(f2);
            });
            
            let tex = '';
            for (let f of combinedFactors) {
                if (!tex) {
                    tex = f;
                } else {
                    let sep = '';
                    if (/[0-9]$/.test(tex) && /^[0-9]/.test(f)) {
                        sep = ' \\cdot ';
                    } else if (/\\[a-zA-Z]+$/.test(tex)) {
                        sep = ' '; // keep e.g. \pi from fusing with the next factor (\pie^{x})
                    }
                    tex += sep + f;
                }
            }
            
            res.push(createPart(n, d, tex, combinedFactors));
        }
    }
    return res;
}

function combineSameTex(parts) {
    if (!parts || parts.length === 0) return [];
    const map = new Map();
    for (let p of parts) {
        if (!p || p.num === 0) continue;
        const key = p.tex || '';
        if (!map.has(key)) {
            map.set(key, { num: p.num, den: p.den, tex: p.tex, factors: [...(p.factors || [])] });
        } else {
            const existing = map.get(key);
            const sum = fracAdd({ n: existing.num, d: existing.den }, { n: p.num, d: p.den });
            existing.num = sum.n;
            existing.den = sum.d;
        }
    }
    const res = [];
    for (let p of map.values()) {
        if (p.num !== 0) {
            res.push(createPart(p.num, p.den, p.tex, p.factors));
        }
    }
    return res;
}

function addParts(partsA, partsB) {
    return partsA.concat(partsB).filter(p => p.num !== 0);
}

function subParts(partsA, partsB) {
    const negB = partsB.map(p => createPart(-p.num, p.den, p.tex, p.factors));
    return partsA.concat(negB).filter(p => p.num !== 0);
}

// Polynomial Simplification Helpers
function fracParse(str) {
    if (!str) return { n: 0, d: 1 };
    if (typeof str === 'number') return { n: str, d: 1 };
    let parts = str.split('/');
    if (parts.length === 2) {
        let n = parseInt(parts[0]), d = parseInt(parts[1]);
        if (d < 0) { n = -n; d = -d; }
        let g = gcd(abs(n), abs(d));
        return { n: n / g, d: d / g };
    }
    return { n: parseInt(str), d: 1 };
}
function fracAdd(a, b) {
    let n = a.n * b.d + b.n * a.d;
    let d = a.d * b.d;
    if (d < 0) { n = -n; d = -d; }
    let g = gcd(abs(n), abs(d));
    return { n: n / g, d: d / g };
}
function fracSub(a, b) {
    return fracAdd(a, { n: -b.n, d: b.d });
}
function fracToStr(a) {
    if (a.n === 0) return '0';
    if (a.d === 1) return a.n.toString();
    return `${a.n}/${a.d}`;
}

// Polynomial Simplification Helpers
function getPolyPower(factors, v) {
    let k = { n: 0, d: 1 };
    for (let f of factors) {
        if (f === v) k = fracAdd(k, { n: 1, d: 1 });
        else if (f === `\\frac{1}{${v}}`) k = fracSub(k, { n: 1, d: 1 });
        else {
            let m = f.match(new RegExp(`^${v}\\^([0-9]+)$`));
            if (m) k = fracAdd(k, { n: parseInt(m[1]), d: 1 });
            else {
                m = f.match(new RegExp(`^${v}\\^\\{?([0-9-]+)\\}?$`));
                if (m) k = fracAdd(k, { n: parseInt(m[1]), d: 1 });
                else {
                    m = f.match(new RegExp(`^\\\\frac\\{1\\}\\{${v}\\^([0-9]+)\\}$`));
                    if (m) k = fracSub(k, { n: parseInt(m[1]), d: 1 });
                    else {
                        m = f.match(new RegExp(`^\\\\frac\\{1\\}\\{${v}\\^\\{?([0-9-]+)\\}?\\}$`));
                        if (m) k = fracSub(k, { n: parseInt(m[1]), d: 1 });
                        else {
                            m = f.match(new RegExp(`^${v}\\^\\{\\\\frac\\{([0-9-]+)\\}\\{([0-9]+)\\}\\}$`));
                            if (m) k = fracAdd(k, { n: parseInt(m[1]), d: parseInt(m[2]) });
                            else {
                                m = f.match(new RegExp(`^\\\\frac\\{1\\}\\{${v}\\^\\{\\\\frac\\{([0-9-]+)\\}\\{([0-9]+)\\}\\}\\}$`));
                                if (m) k = fracSub(k, { n: parseInt(m[1]), d: parseInt(m[2]) });
                            }
                        }
                    }
                }
            }
        }
    }
    return fracToStr(k);
}

function formatPolyPower(kStr, v) {
    let k = fracParse(kStr);
    if (k.n === 0) return '';
    if (k.n === 1 && k.d === 1) return v;
    if (k.n === -1 && k.d === 1) return `\\frac{1}{${v}}`;
    
    if (k.d === 1) {
        return k.n < -1 ? `\\frac{1}{${v}^{${-k.n}}}` : `${v}^{${k.n}}`;
    } else {
        return k.n < 0 ? `\\frac{1}{${v}^{\\frac{${-k.n}}{${k.d}}}}` : `${v}^{\\frac{${k.n}}{${k.d}}}`;
    }
}

function combineLikeTerms(parts, v) {
    let map = {};
    for (let p of parts) {
        let kStr = getPolyPower(p.factors, v);
        if (!map[kStr]) map[kStr] = { num: 0, den: 1 };
        let a = map[kStr].num, b = map[kStr].den;
        let c = p.num, d = p.den;
        let top = a*d + c*b;
        let bot = b*d;
        let g = gcd(abs(top), abs(bot));
        map[kStr].num = top / g;
        map[kStr].den = bot / g;
    }
    let res = [];
    for (let kStr in map) {
        if (map[kStr].num !== 0) {
            let tex = formatPolyPower(kStr, v);
            res.push(createPart(map[kStr].num, map[kStr].den, tex, tex ? [tex] : []));
        }
    }
    return res.sort((a, b) => {
        let kA = fracParse(getPolyPower(a.factors, v));
        let kB = fracParse(getPolyPower(b.factors, v));
        return (kB.n/kB.d) - (kA.n/kA.d);
    });
}

function differentiatePolyParts(parts, v) {
    let dParts = [];
    for (let p of parts) {
        let kStr = getPolyPower(p.factors, v);
        let k = fracParse(kStr);
        if (k.n === 0) continue;
        let newNum = p.num * k.n;
        let newDen = p.den * k.d;
        if (newDen < 0) { newNum = -newNum; newDen = -newDen; }
        
        let newK = fracSub(k, {n: 1, d: 1});
        let newTex = formatPolyPower(fracToStr(newK), v);
        dParts.push(createPart(newNum, newDen, newTex, newTex ? [newTex] : []));
    }
    return combineLikeTerms(dParts, v);
}

function dividePolyParts(partsNum, denPart, v) {
    let res = [];
    let denK = fracParse(getPolyPower(denPart.factors, v));
    for (let p of partsNum) {
        let numK = fracParse(getPolyPower(p.factors, v));
        let newK = fracSub(numK, denK);
        let newNum = p.num * denPart.den;
        let newDen = p.den * denPart.num;
        if (newDen < 0) { newNum = -newNum; newDen = -newDen; }
        let tex = formatPolyPower(fracToStr(newK), v);
        res.push(createPart(newNum, newDen, tex, tex ? [tex] : []));
    }
    return res;
}

function checkPoly(parts, v) {
    return parts.every(p => p.factors.every(f => 
        f === v || f === `\\frac{1}{${v}}` ||
        f.match(new RegExp(`^${v}\\^\\{?([0-9-]+)\\}?$`)) ||
        f.match(new RegExp(`^${v}\\^([0-9]+)$`)) ||
        f.match(new RegExp(`^\\\\frac\\{1\\}\\{${v}\\^([0-9]+)\\}$`)) ||
        f.match(new RegExp(`^\\\\frac\\{1\\}\\{${v}\\^\\{?([0-9-]+)\\}?\\}$`)) ||
        f.match(new RegExp(`^${v}\\^\\{\\\\frac\\{([0-9-]+)\\}\\{([0-9]+)\\}\\}$`)) ||
        f.match(new RegExp(`^\\\\frac\\{1\\}\\{${v}\\^\\{\\\\frac\\{([0-9-]+)\\}\\{([0-9]+)\\}\\}\\}$`))
    ));
}


function partsToTex(parts) {
    if (parts.length === 0) return '0';
    let str = parts.map((p, i) => {
        let n = p.num, d = p.den;
        if (n === 0) return '';
        let sign = n < 0 ? '-' : '+';
        n = abs(n);
        
        let modifiedTex = p.tex;
        let extDen = '';
        
        if (modifiedTex.startsWith('\\frac{1}{')) {
            let depth = 0;
            let braceIdx = -1;
            let contentStart = 9; 
            for(let j = contentStart; j < modifiedTex.length; j++) {
                if (modifiedTex[j] === '{') depth++;
                else if (modifiedTex[j] === '}') {
                    if (depth === 0) { braceIdx = j; break; }
                    else depth--;
                }
            }
            if (braceIdx !== -1) {
                extDen = modifiedTex.substring(contentStart, braceIdx);
                modifiedTex = modifiedTex.substring(braceIdx + 1);
            }
        }
        
        let numStr;
        if (n !== 1 || modifiedTex === '') {
            if (n !== 1 && modifiedTex !== '' && /^[0-9]/.test(modifiedTex)) {
                numStr = `${n} \\cdot ${modifiedTex}`;
            } else {
                numStr = n + modifiedTex;
            }
        } else {
            numStr = modifiedTex;
        }
        let denStr = d !== 1 || extDen === '' ? (d === 1 ? '' : d) + extDen : extDen;
        
        let termTex = denStr === '' ? numStr : `\\frac{${numStr}}{${denStr}}`;
        
        if (termTex === '') termTex = '1';
        
        if (i === 0) {
            return sign === '-' ? '-' + termTex : termTex;
        } else {
            return sign === '-' ? ` - ${termTex}` : ` + ${termTex}`;
        }
    }).filter(x => x).join('');
    
    if (str) {
        str = str.replace(/\\frac\{([^}]*)\}\{([a-z])\}/g, (match, num, den) => {
            let m = num.match(new RegExp(`^([0-9-]*)${den}\\^\\{?(-?\\d+)\\}?$`));
            if (m) {
                let coeff = m[1];
                let p = parseInt(m[2]) - 1;
                let vStr = p === 0 ? '' : (p === 1 ? den : `${den}^{${p}}`);
                let res = coeff + vStr;
                if (res === '' || res === '-') res += '1';
                return res;
            }
            let m2 = num.match(new RegExp(`^([0-9-]*)${den}$`));
            if (m2) {
                let coeff = m2[1];
                let res = coeff;
                if (res === '' || res === '-') res += '1';
                return res;
            }
            return match;
        });
        
        str = str.replace(/\\sin\(([^)]+)\)\\sin\(\1\)/g, '\\sin^2($1)');
        str = str.replace(/\\cos\(([^)]+)\)\\cos\(\1\)/g, '\\cos^2($1)');
        str = str.replace(/\\sin\\left\((.+?)\\right\)\\sin\\left\(\1\\right\)/g, '\\sin^2\\left($1\\right)');
        str = str.replace(/\\cos\\left\((.+?)\\right\)\\cos\\left\(\1\\right\)/g, '\\cos^2\\left($1\\right)');
    }
    
    return str || '0';
}

function getTerm(v, diff, allowConst = true, forceCoeff1 = false) {
    const types = ['poly', 'exp', 'trig', 'log'];
    if (allowConst) types.push('const');
    
    const type = types[rnd(0, types.length - 1)];
    
    let expr, parts, dExpr, dParts, explanation;
    
    const formatVarPow = (varName, power) => {
        let pStr = String(power).trim();
        if (pStr === '0' || pStr === '') return '';
        if (pStr === '1') return varName;
        if (pStr === '-' || pStr === '-1') return `${varName}^{-1}`;
        return `${varName}^{${pStr}}`;
    };
    
    if (type === 'poly') {
        const a = forceCoeff1 ? 1 : (diff === 'easy' ? rnz(-3, 3) : rnz(-5, 5));
        const isFrac = (diff === 'medium' || diff === 'hard' || diff === 'very hard') && rnd(0, 2) === 0;
        let nStr, nTex, num, den, dNum, dDen, dTexExp;
        if (isFrac) {
            num = rnz(-4, 4);
            den = rnd(2, 4);
            let g1 = gcd(abs(num), den);
            num /= g1;
            den /= g1;
            
            if (den === 1) {
                nStr = `${num}`;
                nTex = `${num}`;
            } else {
                nStr = `${num}/${den}`;
                nTex = `\\frac{${num}}{${den}}`;
            }
            
            dNum = num - den;
            dDen = den;
            let g2 = gcd(abs(dNum), dDen);
            let dNumSimp = dNum / g2;
            let dDenSimp = dDen / g2;
            
            if (dDenSimp === 1) {
                dTexExp = `${dNumSimp}`;
            } else {
                dTexExp = `\\frac{${dNumSimp}}{${dDenSimp}}`;
            }
        } else {
            num = diff === 'easy' ? rnz(2, 4) : rnz(-5, 5);
            den = 1;
            nStr = `${num}`;
            nTex = `${num}`;
            dNum = num - 1;
            dDen = 1;
            dTexExp = `${dNum}`;
        }
        
        expr = `(${a}*${v}^(${nStr}))`;
        const baseTex = formatVarPow(v, nTex);
        parts = [createPart(a, 1, baseTex)];
        
        const dBaseTex = formatVarPow(v, dTexExp);
        dExpr = `(${a}*(${nStr})*${v}^(${dNum}/${dDen}))`;
        dParts = [createPart(a * num, den, dBaseTex)];
        
        let baseParts = [createPart(1, 1, baseTex)];
        let dBaseParts = [createPart(num, den, dBaseTex)];
        explanation = `Use Power Rule: $ \\frac{d}{d${v}}[${v}^n] = n${v}^{n-1} $. Derivative of $ ${partsToTex(parts)} $ is $ ${partsToTex(dParts)} $`;
        let baseExplanation = `Use Power Rule: $ \\frac{d}{d${v}}[${v}^n] = n${v}^{n-1} $. Derivative of $ ${partsToTex(baseParts)} $ is $ ${partsToTex(dBaseParts)} $`;
        
        return { expr, parts, dExpr, dParts, baseParts, dBaseParts, explanation, baseExplanation, isConst: false, type };
    }
    
    if (type === 'exp') {
        const a = forceCoeff1 ? 1 : (diff === 'easy' ? rnz(-3, 3) : rnz(-5, 5));
        const base = ((diff === 'hard' || diff === 'very hard') && rnd(0, 1) === 1) ? rnd(2, 5) : 'e';
        expr = `(${a}*${base}^${v})`;
        parts = [createPart(a, 1, `${base}^${v}`)];
        
        let baseParts = [createPart(1, 1, `${base}^${v}`)];
        let dBaseParts;
        if (base === 'e') {
            dExpr = expr;
            dParts = [createPart(a, 1, `e^${v}`)];
            dBaseParts = [createPart(1, 1, `e^${v}`)];
            explanation = `Derivative of $ ${partsToTex(parts)} $ is $ ${partsToTex(dParts)} $`;
        } else {
            dExpr = `(${a}*log(${base})*${base}^${v})`;
            dParts = [createPart(a, 1, `\\ln(${base})${base}^${v}`)];
            dBaseParts = [createPart(1, 1, `\\ln(${base})${base}^${v}`)];
            explanation = `Derivative of $ ${partsToTex(parts)} $ is $ ${partsToTex(dParts)} $`;
        }
        let baseExplanation = `Derivative of $ ${partsToTex(baseParts)} $ is $ ${partsToTex(dBaseParts)} $`;
        return { expr, parts, dExpr, dParts, baseParts, dBaseParts, explanation, baseExplanation, isConst: false, type };
    }
    
    if (type === 'trig') {
        const a = forceCoeff1 ? 1 : rnz(-5, 5);
        const isSin = rnd(0, 1) === 1;
        const trigTex = isSin ? `\\sin(${v})` : `\\cos(${v})`;
        const dTrigTex = isSin ? `\\cos(${v})` : `\\sin(${v})`; // handled sign in dParts
        
        expr = `(${a}*${isSin ? 'sin' : 'cos'}(${v}))`;
        parts = [createPart(a, 1, trigTex)];
        
        dExpr = `(${a}*${isSin ? 'cos' : '(-sin)'}(${v}))`;
        dParts = [createPart(isSin ? a : -a, 1, dTrigTex)];
        
        let baseParts = [createPart(1, 1, trigTex)];
        let dBaseParts = [createPart(isSin ? 1 : -1, 1, dTrigTex)];
        
        explanation = `Derivative of $ ${partsToTex(parts)} $ is $ ${partsToTex(dParts)} $`;
        let baseExplanation = `Derivative of $ ${partsToTex(baseParts)} $ is $ ${partsToTex(dBaseParts)} $`;
        return { expr, parts, dExpr, dParts, baseParts, dBaseParts, explanation, baseExplanation, isConst: false, type };
    }
    
    if (type === 'log') {
        const a = forceCoeff1 ? 1 : rnz(-5, 5);
        expr = `(${a}*log(${v}))`;
        parts = [createPart(a, 1, `\\ln(${v})`)];
        dExpr = `(${a}/${v})`;
        dParts = [createPart(a, 1, `\\frac{1}{${v}}`)];
        let baseParts = [createPart(1, 1, `\\ln(${v})`)];
        let dBaseParts = [createPart(1, 1, `\\frac{1}{${v}}`)];
        explanation = `Derivative of $ ${partsToTex(parts)} $ is $ ${partsToTex(dParts)} $`;
        let baseExplanation = `Derivative of $ ${partsToTex(baseParts)} $ is $ ${partsToTex(dBaseParts)} $`;
        return { expr, parts, dExpr, dParts, baseParts, dBaseParts, explanation, baseExplanation, isConst: false, type };
    }
    
    if (type === 'const') {
        return getConstTerm(true);
    }
}

// Named constants (pi, e, cos(3), ln(2), ...) used as reminders that they differentiate like numbers
function getNamedConstant() {
    const makers = [
        () => ({ expr: 'pi', tex: '\\pi' }),
        () => ({ expr: 'e', tex: 'e' }),
        () => { const n = rnd(2, 4); return { expr: `(pi^${n})`, tex: `\\pi^{${n}}` }; },
        () => { const n = rnd(2, 5); return { expr: `(e^${n})`, tex: `e^{${n}}` }; },
        () => { const n = [2, 3, 5, 6, 7, 10][rnd(0, 5)]; return { expr: `sqrt(${n})`, tex: `\\sqrt{${n}}` }; },
        () => { const k = rnd(2, 9); return { expr: `sin(${k})`, tex: `\\sin(${k})` }; },
        () => { const k = rnd(2, 9); return { expr: `cos(${k})`, tex: `\\cos(${k})` }; },
        () => { const k = rnd(2, 10); return { expr: `log(${k})`, tex: `\\ln(${k})` }; }
    ];
    return makers[rnd(0, makers.length - 1)]();
}

// A standalone constant term, e.g. pi^2, -cos(3), 2ln(5), or an integer
function getConstTerm(allowInt = true) {
    if (allowInt && rnd(0, 4) === 0) {
        const num = rnz(-10, 10);
        return {
            expr: `${num}`, parts: [createPart(num, 1, '')], dExpr: '0', dParts: [],
            explanation: `Derivative of a constant ($ ${num} $) is $ 0 $.`,
            isConst: true, type: 'const'
        };
    }
    const c = getNamedConstant();
    const coefPool = [1, 1, 1, -1, -1, 2, 3, -2, 4, 5];
    const a = coefPool[rnd(0, coefPool.length - 1)];
    const parts = [createPart(a, 1, c.tex)];
    const tex = partsToTex(parts);
    return {
        expr: `(${a}*${c.expr})`, parts, dExpr: '0', dParts: [],
        explanation: `$ ${tex} $ is a constant (there is no variable in it), so its derivative is $ 0 $.`,
        isConst: true, type: 'const'
    };
}

// A term with a named-constant coefficient or exponent, e.g. pi x^3, ln(2) x, cos(3) x^2, x^pi, x^e
function getConstCoefTerm(v, diff) {
    const a = rnd(0, 1) === 0 ? 1 : (diff === 'easy' ? rnz(-3, 3) : rnz(-5, 5));

    if (rnd(0, 3) === 0) {
        const usePi = rnd(0, 1) === 1;
        const cExpr = usePi ? 'pi' : 'e';
        const cTex = usePi ? '\\pi' : 'e';
        const powTex = `${v}^{${cTex}}`;
        const dPowTex = `${cTex} ${v}^{${cTex} - 1}`;
        const parts = [createPart(a, 1, powTex)];
        const dParts = [createPart(a, 1, dPowTex)];
        const baseParts = [createPart(1, 1, powTex)];
        const dBaseParts = [createPart(1, 1, dPowTex)];
        const note = `The Power Rule works for any constant exponent, including $ ${cTex} $.`;
        return {
            expr: `(${a}*${v}^${cExpr})`, parts,
            dExpr: `(${a}*${cExpr}*${v}^(${cExpr}-1))`, dParts, baseParts, dBaseParts,
            explanation: `${note} Derivative of $ ${partsToTex(parts)} $ is $ ${partsToTex(dParts)} $`,
            baseExplanation: `${note} Derivative of $ ${powTex} $ is $ ${dPowTex} $`,
            isConst: false, type: 'constpow'
        };
    }

    const c = getNamedConstant();
    const n = diff === 'easy' ? rnd(1, 3) : rnd(1, 5);
    const powTex = n === 1 ? v : `${v}^{${n}}`;
    const dPowTex = n - 1 === 0 ? '' : (n - 1 === 1 ? v : `${v}^{${n - 1}}`);
    const termTex = `${c.tex} ${powTex}`;
    const dTermTex = dPowTex ? `${c.tex} ${dPowTex}` : c.tex;
    const parts = [createPart(a, 1, termTex)];
    const dParts = [createPart(a * n, 1, dTermTex)];
    const baseParts = [createPart(1, 1, termTex)];
    const dBaseParts = [createPart(n, 1, dTermTex)];
    const note = `$ ${c.tex} $ is just a constant, so keep it as a coefficient and use the Power Rule.`;
    return {
        expr: n === 1 ? `(${a}*${c.expr}*${v})` : `(${a}*${c.expr}*${v}^${n})`, parts,
        dExpr: `(${a * n}*${c.expr}*${v}^${n - 1})`, dParts, baseParts, dBaseParts,
        explanation: `${note} Derivative of $ ${partsToTex(parts)} $ is $ ${partsToTex(dParts)} $`,
        baseExplanation: `${note} Derivative of $ ${termTex} $ is $ ${partsToTex(dBaseParts)} $`,
        isConst: false, type: 'constcoef'
    };
}

function isTooSimilar(u, w) {
    if (u.type === 'exp' && w.type === 'exp') return true;
    if (u.type === 'log' && w.type === 'log') return true;
    if (u.type === 'trig' && w.type === 'trig') {
        const uSin = u.parts[0].tex.includes('sin');
        const wSin = w.parts[0].tex.includes('sin');
        return uSin === wSin;
    }
    return false;
}

function isExprPositiveSomewhere(expr, v) {
    const testPts = [-3, -2, -1, -0.5, 0.5, 1, 2, 3];
    try {
        const compiled = math.compile(expr);
        for (let pt of testPts) {
            try {
                const val = compiled.evaluate({ [v]: pt });
                if (typeof val === 'number' && !isNaN(val) && isFinite(val) && val > 0) {
                    return true;
                }
            } catch(e) {}
        }
    } catch(e) {}
    return false;
}

function termToNode(term) {
    return {
        expr: term.expr,
        tex: partsToTex(term.parts),
        dExpr: term.dExpr,
        parts: term.parts,
        dParts: term.dParts,
        type: term.type
    };
}

// Clean building-block terms modeled after the Gradescope practice sets
function getSimpleTerm(v, diff, noHiddenChain = false) {
    const kindPool = diff === 'easy'
        ? ['linear', 'monomial', 'monomial']
        : ['linear', 'linear', 'monomial', 'exp', 'trig', 'log'];
    const kind = kindPool[rnd(0, kindPool.length - 1)];

    if (kind === 'linear') {
        const a = rnz(-6, 6);
        const aTex = a === 1 ? '' : (a === -1 ? '-' : `${a}`);
        if (rnd(0, 3) === 0) {
            // Constant reminder inside the chain, e.g. sin(3x + pi) or (2x - ln(5))^3
            const c = getNamedConstant();
            const s = rnd(0, 1) === 1 ? 1 : -1;
            return {
                expr: `(${a}*${v} + ${s}*${c.expr})`,
                tex: `${aTex}${v} ${s > 0 ? '+' : '-'} ${c.tex}`,
                dExpr: `${a}`,
                parts: [createPart(a, 1, v), createPart(s, 1, c.tex)],
                dParts: [createPart(a, 1, '')],
                type: 'linear'
            };
        }
        const b = rnz(-8, 8);
        const sign = b >= 0 ? '+' : '-';
        const expr = `(${a}*${v} + ${b})`;
        const tex = `${aTex}${v} ${sign} ${abs(b)}`;
        return {
            expr,
            tex,
            dExpr: `${a}`,
            parts: [createPart(a, 1, v), createPart(b, 1, '')],
            dParts: [createPart(a, 1, '')],
            type: 'linear'
        };
    }

    if (kind === 'monomial') {
        const a = rnd(0, 2) === 0 ? 1 : rnz(-5, 5);
        const n = diff === 'easy' ? rnd(1, 3) : rnd(1, 5);
        const expr = n === 1 ? `(${a}*${v})` : `(${a}*${v}^${n})`;
        const powTex = n === 1 ? v : `${v}^{${n}}`;
        const dPowTex = n - 1 === 0 ? '' : (n - 1 === 1 ? v : `${v}^{${n - 1}}`);
        return {
            expr,
            tex: partsToTex([createPart(a, 1, powTex)]),
            dExpr: n === 1 ? `${a}` : `(${a * n}*${v}^${n - 1})`,
            parts: [createPart(a, 1, powTex)],
            dParts: [createPart(a * n, 1, dPowTex)],
            type: 'power'
        };
    }

    if (kind === 'exp') {
        const a = rnd(0, 1) === 0 ? 1 : rnz(-4, 4);
        const k = (diff === 'easy' || noHiddenChain) ? 1 : rnz(-3, 3);
        const kTex = k === 1 ? v : (k === -1 ? `-${v}` : `${k}${v}`);
        const expr = k === 1 ? `(${a}*e^${v})` : `(${a}*e^(${k}*${v}))`;
        const dExpr = k === 1 ? `(${a}*e^${v})` : `(${a * k}*e^(${k}*${v}))`;
        const eTex = `e^{${kTex}}`;
        return {
            expr,
            tex: partsToTex([createPart(a, 1, eTex)]),
            dExpr,
            parts: [createPart(a, 1, eTex)],
            dParts: [createPart(a * k, 1, eTex)],
            type: 'exp'
        };
    }

    if (kind === 'trig') {
        const a = rnd(0, 1) === 0 ? 1 : rnz(-4, 4);
        const isSin = rnd(0, 1) === 1;
        const fn = isSin ? 'sin' : 'cos';
        const dFnTex = isSin ? '\\cos' : '\\sin';
        const expr = `(${a}*${fn}(${v}))`;
        const dExpr = `(${a}*${isSin ? 'cos' : '(-sin)'}(${v}))`;
        return {
            expr,
            tex: partsToTex([createPart(a, 1, `\\${fn}(${v})`)]),
            dExpr,
            parts: [createPart(a, 1, `\\${fn}(${v})`)],
            dParts: [createPart(isSin ? a : -a, 1, `${dFnTex}(${v})`)],
            type: 'trig'
        };
    }

    // log
    const a = rnd(0, 1) === 0 ? 1 : rnz(-4, 4);
    return {
        expr: `(${a}*log(${v}))`,
        tex: partsToTex([createPart(a, 1, `\\ln(${v})`)]),
        dExpr: `(${a}/${v})`,
        parts: [createPart(a, 1, `\\ln(${v})`)],
        dParts: [createPart(a, 1, `\\frac{1}{${v}}`)],
        type: 'log'
    };
}

function pickChainOuterType(innerNode, prevOuterType, v, allowPower = true, diff = 'medium') {
    let outerTypes = ['power', 'exp', 'trig', 'log'];
    if (!allowPower || prevOuterType === 'power' || prevOuterType === 'exp') {
        outerTypes = outerTypes.filter(t => t !== 'power');
    } else if (innerNode.parts && innerNode.parts.length === 1 && (checkPoly(innerNode.parts, v) || innerNode.type === 'exp')) {
        outerTypes = outerTypes.filter(t => t !== 'power');
    }
    if (prevOuterType === 'exp') {
        outerTypes = outerTypes.filter(t => t !== 'log');
    }
    if (innerNode.type === 'log' || prevOuterType === 'log') {
        outerTypes = outerTypes.filter(t => t !== 'log');
    }
    if ((diff === 'easy' || diff === 'medium' || diff === 'hard') && (innerNode.type === 'trig' || prevOuterType === 'trig')) {
        outerTypes = outerTypes.filter(t => t !== 'trig');
    }
    if (!isExprPositiveSomewhere(innerNode.expr, v)) {
        outerTypes = outerTypes.filter(t => t !== 'log');
    }
    if (outerTypes.length === 0) outerTypes = ['trig', 'exp'];
    return outerTypes[rnd(0, outerTypes.length - 1)];
}

function applySingleChainLayer(innerNode, oType, v, diff) {
    let expr, tex, dExpr, dOuterParts, outerDesc, dParts;
    const innerTex = innerNode.tex;

    if (oType === 'power') {
        const n = diff === 'easy' ? rnd(2, 3) : rnd(2, 5);
        expr = `(${innerNode.expr})^${n}`;
        tex = `\\left(${innerTex}\\right)^{${n}}`;
        outerDesc = `u^{${n}}`;
        const innerP = `\\left(${innerTex}\\right)`;
        const dOuterTex = (n - 1 === 1) ? innerP : `${innerP}^{${n - 1}}`;
        if (n - 1 === 1 && innerNode.parts && innerNode.parts.length === 1) {
            dOuterParts = innerNode.parts.map(p => createPart(n * p.num, p.den, p.tex, p.factors));
        } else {
            dOuterParts = [createPart(n, 1, dOuterTex)];
        }
        dExpr = `(${n}*(${innerNode.expr})^${n - 1} * (${innerNode.dExpr}))`;
        dParts = multiplyParts(dOuterParts, innerNode.dParts);
    } else if (oType === 'exp') {
        const base = ((diff === 'hard' || diff === 'very hard') && rnd(0, 1) === 1) ? rnd(2, 5) : 'e';
        expr = `(${base}^(${innerNode.expr}))`;
        tex = `${base}^{\\left(${innerTex}\\right)}`;
        outerDesc = `${base}^{u}`;
        if (base === 'e') {
            dOuterParts = [createPart(1, 1, tex)];
            dExpr = `(e^(${innerNode.expr}) * (${innerNode.dExpr}))`;
        } else {
            dOuterParts = [createPart(1, 1, `\\ln(${base})${tex}`)];
            dExpr = `(log(${base})*${base}^(${innerNode.expr}) * (${innerNode.dExpr}))`;
        }
        dParts = multiplyParts(dOuterParts, innerNode.dParts);
    } else if (oType === 'trig') {
        const isSin = rnd(0, 1) === 1;
        const trig = isSin ? 'sin' : 'cos';
        const dTrig = isSin ? '\\cos' : '\\sin';
        expr = `${trig}(${innerNode.expr})`;
        tex = `\\${trig}\\left(${innerTex}\\right)`;
        outerDesc = `\\${trig}(u)`;
        dOuterParts = [createPart(isSin ? 1 : -1, 1, `${dTrig}\\left(${innerTex}\\right)`)];
        dExpr = `(${isSin ? 'cos' : '-sin'}(${innerNode.expr}) * (${innerNode.dExpr}))`;
        dParts = multiplyParts(dOuterParts, innerNode.dParts);
    } else {
        expr = `log(${innerNode.expr})`;
        tex = `\\ln\\left(${innerTex}\\right)`;
        outerDesc = `\\ln(u)`;
        dOuterParts = [createPart(1, 1, `\\frac{1}{${innerTex}}`)];
        dExpr = `(1/(${innerNode.expr}) * (${innerNode.dExpr}))`;

        let iParts = innerNode.parts;
        let diParts = innerNode.dParts;
        if (iParts && iParts.length > 0 && diParts.length > 0 && iParts[0].num < 0 && diParts[0].num < 0) {
            iParts = iParts.map(p => createPart(-p.num, p.den, p.tex, p.factors));
            diParts = diParts.map(p => createPart(-p.num, p.den, p.tex, p.factors));
        }
        const cleanInnerTex = iParts ? partsToTex(iParts) : innerTex;
        const dInnerTex = partsToTex(diParts);
        const uPoly = iParts && checkPoly(iParts, v) && iParts.length === 1;
        const duPoly = checkPoly(diParts, v);
        if (uPoly && duPoly) {
            dParts = combineLikeTerms(dividePolyParts(diParts, iParts[0], v), v);
        } else if (cleanInnerTex === dInnerTex) {
            dParts = [createPart(1, 1, '')];
        } else {
            dParts = [createPart(1, 1, `\\frac{${dInnerTex}}{${cleanInnerTex}}`)];
        }
    }

    return {
        expr,
        tex,
        dExpr,
        parts: [createPart(1, 1, tex)],
        dParts,
        dOuterParts,
        outerDesc,
        oType,
        innerTex
    };
}

function buildChainNode(v, diff, layers = 1, forceSimpleCore = false) {
    const numLayers = Math.max(1, Math.min(3, layers));
    let curr;

    if (numLayers >= 2 || forceSimpleCore || diff === 'easy') {
        // Keep core free of hidden e^(kx) chains so total chain count stays <= 3
        curr = getSimpleTerm(v, diff === 'easy' ? 'easy' : 'medium', true);
    } else {
        const inner = rnd(0, 1) === 0 ? getSimpleTerm(v, diff, true) : termToNode(getTerm(v, diff, false));
        curr = inner;
        if ((diff === 'hard' || diff === 'very hard') && rnd(0, 2) === 0) {
            const inner2 = getSimpleTerm(v, diff, true);
            const sumParts = addParts(inner.parts, inner2.parts);
            const dSumParts = addParts(inner.dParts, inner2.dParts);
            curr = {
                expr: `(${inner.expr} + ${inner2.expr})`,
                tex: partsToTex(sumParts),
                dExpr: `(${inner.dExpr} + ${inner2.dExpr})`,
                parts: sumParts,
                dParts: dSumParts,
                type: 'sum'
            };
        }
    }

    const baseNode = curr;
    const layerInfo = [];
    let prevOType = null;

    for (let i = 0; i < numLayers; i++) {
        const oType = pickChainOuterType(curr, prevOType, v, true, diff);
        const next = applySingleChainLayer(curr, oType, v, diff);
        layerInfo.push(next);
        curr = next;
        prevOType = oType;
    }

    let steps;
    if (numLayers === 1) {
        const only = layerInfo[0];
        steps = [
            `Use the Chain Rule: $ \\frac{d}{d${v}}[f(u)] = f'(u) \\cdot u' $`,
            `The inner function is $ u = ${baseNode.tex} $`,
            `Its derivative is $ u' = ${partsToTex(baseNode.dParts)} $`,
            `The derivative of the outer function, leaving the inner function alone, is $ ${partsToTex(only.dOuterParts)} $`,
            `Substitute into the Chain Rule $ f'(u) \\cdot u' $: $ \\left(${partsToTex(only.dOuterParts)}\\right)\\left(${partsToTex(baseNode.dParts)}\\right) $`,
            `Final Answer (Combine and Simplify): $ ${partsToTex(curr.dParts)} $`
        ];
    } else {
        steps = [
            `Use the Chain Rule (${numLayers} times, working from the outside in): $ \\frac{d}{d${v}}[f(u)] = f'(u) \\cdot u' $`
        ];
        for (let i = layerInfo.length - 1; i >= 0; i--) {
            const L = layerInfo[i];
            steps.push(`Outer layer $ ${L.outerDesc} $ with $ u = ${L.innerTex} $ gives factor $ ${partsToTex(L.dOuterParts)} $`);
        }
        steps.push(`Innermost derivative: $ \\frac{d}{d${v}}\\left[${baseNode.tex}\\right] = ${partsToTex(baseNode.dParts)} $`);
        const factorTex = layerInfo.slice().reverse().map(L => `\\left(${partsToTex(L.dOuterParts)}\\right)`).join('') + `\\left(${partsToTex(baseNode.dParts)}\\right)`;
        steps.push(`Multiply all chain factors together: $ ${factorTex} $`);
        steps.push(`Final Answer (Combine and Simplify): $ ${partsToTex(curr.dParts)} $`);
    }

    return {
        expr: curr.expr,
        tex: curr.tex,
        dExpr: curr.dExpr,
        parts: curr.parts,
        dParts: curr.dParts,
        steps,
        layers: numLayers
    };
}

const generators = {
    basic: {
        generate: (v, diff) => {
            if (diff === 'very hard' && rnd(0, 2) === 0) {
                const isDiv = rnd(0, 1) === 1;
                if (isDiv) {
                    const a = rnz(-5, 5), b = rnz(-5, 5);
                    const n = rnd(3, 6), m = rnd(1, 2), k = rnd(1, 4);
                    const expr = `(${a}*${v}^${n} + ${b}*${v}^${m}) / (${v}^${k})`;
                    
                    const numParts = [
                        createPart(a, 1, formatPolyPower(n.toString(), v)),
                        createPart(b, 1, formatPolyPower(m.toString(), v))
                    ];
                    const denPart = createPart(1, 1, formatPolyPower(k.toString(), v));
                    const denTex = partsToTex([denPart]);
                    const tex = `\\frac{${partsToTex(numParts)}}{${denTex}}`;
                    
                    const t1Tex = `\\frac{${partsToTex([numParts[0]])}}{${denTex}}`;
                    const t2Num = createPart(abs(b), 1, formatPolyPower(m.toString(), v));
                    const t2Tex = `\\frac{${partsToTex([t2Num])}}{${denTex}}`;
                    const simpTex1 = `${t1Tex} ${b > 0 ? '+' : '-'} ${t2Tex}`;
                    
                    const simpParts = [
                        createPart(a, 1, formatPolyPower((n - k).toString(), v)),
                        createPart(b, 1, formatPolyPower((m - k).toString(), v))
                    ];
                    const simpTex2 = partsToTex(simpParts);
                    
                    const da = a * (n - k);
                    const db = b * (m - k);
                    let dParts = combineSameTex([
                        createPart(da, 1, formatPolyPower((n - k - 1).toString(), v)),
                        createPart(db, 1, formatPolyPower((m - k - 1).toString(), v))
                    ]);
                    
                    const steps = [
                        "Simplify the expression first by dividing each term by the denominator.",
                        `$ ${tex} = ${simpTex1} $`,
                        `$ = ${simpTex2} $`,
                        "Now apply the Power Rule to each term.",
                        `Final Answer: $ ${partsToTex(dParts)} $`
                    ];
                    return { expr, tex, dExpr: `(${da}*${v}^${n-k-1} + ${db}*${v}^${m-k-1})`, steps, rules: ['basic', 'quotient'] };
                }
            }
            
            let numTerms = 1;
            if (diff === 'medium') numTerms = 2;
            else if (diff === 'hard') numTerms = rnd(2, 3);
            else if (diff === 'very hard') numTerms = rnd(3, 4);
            
            const terms = [];
            for (let i = 0; i < numTerms; i++) {
                terms.push(getTerm(v, diff, i > 0 && diff !== 'easy')); // only allow const if not first term and not easy
            }
            
            // Constant reminders: pi x^3, ln(2) x, x^e, and standalone constants like cos(3) or pi^2
            if (Math.random() < (diff === 'easy' ? 0.3 : 0.4)) {
                terms[rnd(0, terms.length - 1)] = getConstCoefTerm(v, diff);
            }
            if (!terms.some(t => t.isConst) && Math.random() < (diff === 'easy' ? 0.35 : 0.5)) {
                terms.splice(rnd(1, terms.length), 0, getConstTerm(diff !== 'easy'));
            }
            
            const expr = terms.map(t => t.expr).join(' + ');
            let allParts = [];
            terms.forEach(t => allParts = addParts(allParts, t.parts));
            const tex = partsToTex(allParts);
            
            const dExpr = terms.map(t => t.dExpr).join(' + ');
            let allDParts = [];
            terms.filter(t => !t.isConst).forEach(t => allDParts = addParts(allDParts, t.dParts));
            
            let steps = [];
            if (terms.length > 1) {
                steps.push("Use the Sum and Difference Rules to differentiate term by term.");
                steps.push(...terms.map((t, i) => `Term ${i+1}: ${t.explanation}`));
            } else {
                let t = terms[0];
                let num = abs(t.parts[0].num);
                let den = t.parts[0].den;
                if (num !== 1 || den !== 1) {
                    let cTex = partsToTex([createPart(t.parts[0].num, t.parts[0].den, '')]);
                    steps.push("Use the Constant Multiple Rule to leave the constant factor outside the derivative.");
                    steps.push(t.baseExplanation);
                    steps.push(`Multiply the constant back: $ ${cTex} \\cdot \\left(${partsToTex(t.dBaseParts)}\\right) = ${partsToTex(t.dParts)} $`);
                } else {
                    steps.push(t.explanation);
                }
            }
            steps.push(`Final Answer: $ ${partsToTex(allDParts)} $`);
            
            return { expr, tex, dExpr, steps };
        }
    },
    product: {
        generate: (v, diff) => {
            if (diff === 'very hard' && rnd(0, 2) === 0) {
                // Product of 3
                let u1 = getTerm(v, diff, false);
                let u2 = getTerm(v, diff, false, true);
                while (isTooSimilar(u1, u2)) u2 = getTerm(v, diff, false, true);
                let u3 = getTerm(v, diff, false, true);
                while (isTooSimilar(u1, u3) || isTooSimilar(u2, u3)) u3 = getTerm(v, diff, false, true);
                
                const expr = `(${u1.expr}) * (${u2.expr}) * (${u3.expr})`;
                const tex = `\\left(${partsToTex(u1.parts)}\\right) \\left(${partsToTex(u2.parts)}\\right) \\left(${partsToTex(u3.parts)}\\right)`;
                const dExpr = `(${u1.dExpr})*(${u2.expr})*(${u3.expr}) + (${u1.expr})*(${u2.dExpr})*(${u3.expr}) + (${u1.expr})*(${u2.expr})*(${u3.dExpr})`;
                
                let u1Poly = checkPoly(u1.parts, v);
                let u2Poly = checkPoly(u2.parts, v);
                let u3Poly = checkPoly(u3.parts, v);
                if (u1Poly && u2Poly && u3Poly) {
                    let p = multiplyParts(u1.parts, u2.parts);
                    let simplifiedParts = combineLikeTerms(multiplyParts(p, u3.parts), v);
                    let simplifiedTex = partsToTex(simplifiedParts);
                    let allDParts = differentiatePolyParts(simplifiedParts, v);
                    const steps = [
                        `Since all factors are polynomials, simplify the expression first by multiplying.`,
                        `$ ${tex} = ${simplifiedTex} $`,
                        `Now, apply the Power Rule term by term.`,
                        `Final Answer: $ ${partsToTex(allDParts)} $`
                    ];
                    return { expr, tex, dExpr, steps, rules: ['product', 'basic'] };
                }
                
                let p1 = multiplyParts(multiplyParts(u1.dParts, u2.parts), u3.parts);
                let p2 = multiplyParts(multiplyParts(u1.parts, u2.dParts), u3.parts);
                let p3 = multiplyParts(multiplyParts(u1.parts, u2.parts), u3.dParts);
                let allDParts = combineSameTex(addParts(addParts(p1, p2), p3));
                
                const steps = [
                    "Use the generalized Product Rule for three functions: $(uvw)' = u'vw + uv'w + uvw'$",
                    `Find derivatives of each part:`,
                    `$ (${partsToTex(u1.parts)})' = ${partsToTex(u1.dParts)} $`,
                    `$ (${partsToTex(u2.parts)})' = ${partsToTex(u2.dParts)} $`,
                    `$ (${partsToTex(u3.parts)})' = ${partsToTex(u3.dParts)} $`,
                    `Substitute into the formula: $ \\left(${partsToTex(u1.dParts)}\\right)\\left(${partsToTex(u2.parts)}\\right)\\left(${partsToTex(u3.parts)}\\right) + \\left(${partsToTex(u1.parts)}\\right)\\left(${partsToTex(u2.dParts)}\\right)\\left(${partsToTex(u3.parts)}\\right) + \\left(${partsToTex(u1.parts)}\\right)\\left(${partsToTex(u2.parts)}\\right)\\left(${partsToTex(u3.dParts)}\\right) $`,
                    `Final Answer (Combine and Simplify): $ ${partsToTex(allDParts)} $`
                ];
                return { expr, tex, dExpr, steps };
            }
            
            let u = getTerm(v, diff, false);
            let w = getTerm(v, diff, false, true);
            while (isTooSimilar(u, w)) w = getTerm(v, diff, false, true);
            
            let uExpr = u.expr, uParts = u.parts, duExpr = u.dExpr, duParts = u.dParts;
            let wExpr = w.expr, wParts = w.parts, dwExpr = w.dExpr, dwParts = w.dParts;
            
            if ((diff === 'hard' || diff === 'very hard') && rnd(0, 1) === 1) {
                const u2 = getTerm(v, diff, true);
                uExpr = `(${u.expr} + ${u2.expr})`;
                uParts = addParts(u.parts, u2.parts);
                duExpr = `(${u.dExpr} + ${u2.dExpr})`;
                duParts = addParts(u.dParts, u2.dParts);
            } else if (rnd(0, 3) === 0) {
                // Constant reminder inside a factor, e.g. (x^2 + cos(3)) sin(x)
                const c = getConstTerm(false);
                uExpr = `(${u.expr} + ${c.expr})`;
                uParts = addParts(u.parts, c.parts);
            }
            
            const expr = `(${uExpr}) * (${wExpr})`;
            const tex = `\\left(${partsToTex(uParts)}\\right) \\left(${partsToTex(wParts)}\\right)`;
            const dExpr = `(${duExpr})*(${wExpr}) + (${uExpr})*(${dwExpr})`;
            
            let uPoly = checkPoly(uParts, v);
            let wPoly = checkPoly(wParts, v);
            if (uPoly && wPoly) {
                let simplifiedParts = combineLikeTerms(multiplyParts(uParts, wParts), v);
                let simplifiedTex = partsToTex(simplifiedParts);
                let allDParts = differentiatePolyParts(simplifiedParts, v);
                const steps = [
                    `Since both factors are polynomials, it is easier to simplify the expression first by multiplying.`,
                    `$ ${tex} = ${simplifiedTex} $`,
                    `Now, apply the Power Rule term by term.`,
                    `Final Answer: $ ${partsToTex(allDParts)} $`
                ];
                return { expr, tex, dExpr, steps, rules: ['product', 'basic'] };
            }
            
            let term1 = multiplyParts(duParts, wParts);
            let term2 = multiplyParts(uParts, dwParts);
            let allDParts = combineSameTex(addParts(term1, term2));
            
            const steps = [
                `Use the Product Rule: $ \\frac{d}{d${v}}[A \\cdot B] = A'B + AB' $`,
                `Identify $ A = ${partsToTex(uParts)} $ and $ B = ${partsToTex(wParts)} $`,
                `Find derivatives: $ A' = ${partsToTex(duParts)} $ and $ B' = ${partsToTex(dwParts)} $`,
                `Substitute into the formula: $ \\left(${partsToTex(duParts)}\\right)\\left(${partsToTex(wParts)}\\right) + \\left(${partsToTex(uParts)}\\right)\\left(${partsToTex(dwParts)}\\right) $`,
                `Final Answer (Combine and Simplify): $ ${partsToTex(allDParts)} $`
            ];
            
            return { expr, tex, dExpr, steps };
        }
    },
    quotient: {
        generate: (v, diff) => {
            let u = getTerm(v, diff, false);
            let w = getTerm(v, diff, false, true);
            while (isTooSimilar(u, w)) w = getTerm(v, diff, false, true);
            
            let uExpr = u.expr, uParts = u.parts, duExpr = u.dExpr, duParts = u.dParts;
            let wExpr = w.expr, wParts = w.parts, dwExpr = w.dExpr, dwParts = w.dParts;
            
            if (diff === 'hard' || diff === 'very hard') {
                const u2 = getTerm(v, diff, true);
                uExpr = `(${u.expr} + ${u2.expr})`;
                uParts = addParts(u.parts, u2.parts);
                duExpr = `(${u.dExpr} + ${u2.dExpr})`;
                duParts = addParts(u.dParts, u2.dParts);
                
                if (diff === 'very hard') {
                    const w2 = getTerm(v, diff, true, true);
                    wExpr = `(${w.expr} + ${w2.expr})`;
                    wParts = addParts(w.parts, w2.parts);
                    dwExpr = `(${w.dExpr} + ${w2.dExpr})`;
                    dwParts = addParts(w.dParts, w2.dParts);
                }
            } else if (rnd(0, 3) === 0) {
                // Constant reminder in the numerator, e.g. (e^x + ln(2)) / x^3
                const c = getConstTerm(false);
                uExpr = `(${u.expr} + ${c.expr})`;
                uParts = addParts(u.parts, c.parts);
            }
            if (uParts.length > 0 && wParts.length > 0 && uParts[0].num < 0 && wParts[0].num < 0) {
                uParts = uParts.map(p => createPart(-p.num, p.den, p.tex, p.factors));
                wParts = wParts.map(p => createPart(-p.num, p.den, p.tex, p.factors));
                duParts = duParts.map(p => createPart(-p.num, p.den, p.tex, p.factors));
                dwParts = dwParts.map(p => createPart(-p.num, p.den, p.tex, p.factors));
                
                uExpr = `-(${uExpr})`;
                wExpr = `-(${wExpr})`;
                duExpr = `-(${duExpr})`;
                dwExpr = `-(${dwExpr})`;
            }
            
            const expr = `(${uExpr}) / (${wExpr})`;
            const tex = `\\frac{${partsToTex(uParts)}}{${partsToTex(wParts)}}`;
            const dExpr = `((${duExpr})*(${wExpr}) - (${uExpr})*(${dwExpr})) / ((${wExpr})^2)`;
            
            let uPoly = checkPoly(uParts, v);
            let wPoly = checkPoly(wParts, v);
            if (uPoly && wPoly && wParts.length === 1) {
                let simplifiedParts = combineLikeTerms(dividePolyParts(uParts, wParts[0], v), v);
                let simplifiedTex = partsToTex(simplifiedParts);
                let allDParts = differentiatePolyParts(simplifiedParts, v);
                const steps = [
                    `Since the numerator and denominator are both polynomials and the denominator is a single term, simplify the expression first by dividing each term.`,
                    `$ ${tex} = ${simplifiedTex} $`,
                    `Now, apply the Power Rule term by term.`,
                    `Final Answer: $ ${partsToTex(allDParts)} $`
                ];
                return { expr, tex, dExpr, steps, rules: ['quotient', 'basic'] };
            }
            
            let hiDLo = multiplyParts(duParts, wParts);
            let loDHi = multiplyParts(uParts, dwParts);
            let numParts = subParts(hiDLo, loDHi);
            let numTex = partsToTex(numParts);
            let wTex = partsToTex(wParts);
            let denTex = `\\left(${wTex}\\right)^2`;
            let finalNumTex = numTex;
            
            if (wParts.length === 1 && wParts[0].factors.length === 1) {
                let f = wParts[0].factors[0];
                let numSq = wParts[0].num * wParts[0].num;
                let denSq = wParts[0].den * wParts[0].den;
                
                let newNumParts = numParts.map(p => createPart(p.num * denSq, p.den, p.tex, p.factors));
                let newDenNum = numSq;
                
                let lcmDen = 1;
                for (let p of newNumParts) {
                    lcmDen = (lcmDen * p.den) / gcd(lcmDen, p.den);
                }
                
                newNumParts = newNumParts.map(p => createPart(p.num * (lcmDen / p.den), 1, p.tex, p.factors));
                newDenNum *= lcmDen;
                
                let overallGcd = abs(newDenNum);
                for (let p of newNumParts) {
                    overallGcd = gcd(overallGcd, abs(p.num));
                }
                
                newNumParts = newNumParts.map(p => createPart(p.num / overallGcd, 1, p.tex, p.factors));
                newDenNum /= overallGcd;
                
                finalNumTex = partsToTex(newNumParts);
                
                let coeffSq = newDenNum === 1 ? '' : newDenNum;
                
                let distributedTex = null;
                if (f === `e^${v}`) distributedTex = `${coeffSq}e^{2${v}}`;
                else if (f === `\\sin(${v})`) distributedTex = `${coeffSq}\\sin^2(${v})`;
                else if (f === `\\cos(${v})`) distributedTex = `${coeffSq}\\cos^2(${v})`;
                else if (f === `\\ln(${v})`) distributedTex = `${coeffSq}\\ln^2(${v})`;
                else if (f === v) distributedTex = `${coeffSq}${v}^2`;
                else {
                    let m = f.match(new RegExp(`^${v}\\^\\{?([0-9-]+)\\}?$`));
                    if (m) distributedTex = `${coeffSq}${v}^{${parseInt(m[1])*2}}`;
                    else {
                        m = f.match(/^([0-9]+)\^([a-z])$/);
                        if (m) {
                            let sep = coeffSq !== '' && /^[0-9]/.test(m[1]) ? ' \\cdot ' : '';
                            distributedTex = `${coeffSq}${sep}${m[1]}^{2${m[2]}}`;
                        }
                        else {
                            m = f.match(new RegExp(`^${v}\\^\\{\\\\frac\\{([0-9-]+)\\}\\{([0-9]+)\\}\\}$`));
                            if (m) {
                                let n = parseInt(m[1]) * 2;
                                let d = parseInt(m[2]);
                                let g = gcd(abs(n), d);
                                n /= g; d /= g;
                                if (d === 1) distributedTex = `${coeffSq}${n === 1 ? v : `${v}^{${n}}`}`;
                                else distributedTex = `${coeffSq}${v}^{\\frac{${n}}{${d}}}`;
                            }
                        }
                    }
                }
                
                if (distributedTex !== null) {
                    denTex = distributedTex === '' ? '1' : distributedTex;
                }
            }
            
            const steps = [
                `Use the Quotient Rule: $ \\frac{d}{d${v}}\\left[\\frac{\\text{Hi}}{\\text{Lo}}\\right] = \\frac{\\text{dHi} \\cdot \\text{Lo} - \\text{Hi} \\cdot \\text{dLo}}{\\text{Lo}^2} $`,
                `Identify numerator $ \\text{Hi} = ${partsToTex(uParts)} $ and denominator $ \\text{Lo} = ${partsToTex(wParts)} $`,
                `Find derivatives: $ \\text{dHi} = ${partsToTex(duParts)} $ and $ \\text{dLo} = ${partsToTex(dwParts)} $`,
                `Combine the numerator: $ \\text{dHi}\\cdot\\text{Lo} - \\text{Hi}\\cdot\\text{dLo} = ${numTex} $`,
                `Combine the unsimplified numerator and denominator: $ \\frac{${numTex}}{\\left(${wTex}\\right)^2} $`,
                `Final Answer: $ ${denTex === '1' ? finalNumTex : `\\frac{${finalNumTex}}{${denTex}}`} $`
            ];
            
            return { expr, tex, dExpr, steps };
        }
    },
    chain: {
        generate: (v, diff) => {
            let layers = 1;
            if (diff === 'easy') {
                layers = 1;
            } else if (diff === 'medium') {
                layers = Math.random() < 0.7 ? 1 : 2;
            } else if (diff === 'hard') {
                // Middle ground: 2-layer chains (or 1-layer with a richer inner expression), keeping 3-layer for Very Hard
                layers = Math.random() < 0.8 ? 2 : 1;
            } else {
                layers = Math.random() < 0.3 ? 2 : 3;
            }
            const node = buildChainNode(v, diff, layers);
            return { expr: node.expr, tex: node.tex, dExpr: node.dExpr, steps: node.steps };
        }
    },
    combined: {
        generate: (v, diff) => {
            let patterns;
            if (diff === 'easy') {
                patterns = ['product_chain', 'quotient_chain'];
            } else if (diff === 'medium') {
                patterns = ['product_chain', 'quotient_chain'];
            } else if (diff === 'hard') {
                patterns = ['product_chain', 'quotient_chain', 'chain_product', 'quotient_product'];
            } else {
                patterns = ['product_chain', 'quotient_chain', 'chain_product', 'chain_quotient', 'quotient_product'];
            }
            const pattern = patterns[rnd(0, patterns.length - 1)];
            const chainLayers = (diff === 'very hard' && rnd(0, 1) === 1) ? 2 : 1;

            if (pattern === 'product_chain') {
                const chainFirst = rnd(0, 1) === 1;
                const bothChain = (diff === 'medium' && rnd(0, 2) === 0) || ((diff === 'hard' || diff === 'very hard') && rnd(0, 1) === 1);
                const A = (chainFirst || bothChain) ? buildChainNode(v, diff, chainLayers, true) : getSimpleTerm(v, diff, true);
                const B = (!chainFirst || bothChain) ? buildChainNode(v, diff, 1, true) : getSimpleTerm(v, diff, true);

                const expr = `(${A.expr})*(${B.expr})`;
                const tex = `\\left(${A.tex}\\right) \\left(${B.tex}\\right)`;
                const dExpr = `(${A.dExpr})*(${B.expr}) + (${A.expr})*(${B.dExpr})`;
                const term1 = multiplyParts(A.dParts, B.parts);
                const term2 = multiplyParts(A.parts, B.dParts);
                const allDParts = combineSameTex(addParts(term1, term2));

                const steps = [
                    `Use the Product Rule together with the Chain Rule: $ \\frac{d}{d${v}}[A \\cdot B] = A'B + AB' $`,
                    `Identify $ A = ${A.tex} $ and $ B = ${B.tex} $`,
                    `Differentiate each factor (applying the Chain Rule where needed): $ A' = ${partsToTex(A.dParts)} $ and $ B' = ${partsToTex(B.dParts)} $`,
                    `Substitute into the Product Rule: $ \\left(${partsToTex(A.dParts)}\\right)\\left(${B.tex}\\right) + \\left(${A.tex}\\right)\\left(${partsToTex(B.dParts)}\\right) $`,
                    `Final Answer (Combine and Simplify): $ ${partsToTex(allDParts)} $`
                ];
                return { expr, tex, dExpr, steps, rules: ['combined'] };
            }

            if (pattern === 'quotient_chain') {
                const chainTop = rnd(0, 1) === 1;
                const bothChain = (diff === 'medium' && rnd(0, 2) === 0) || ((diff === 'hard' || diff === 'very hard') && rnd(0, 1) === 1);
                const Hi = (chainTop || bothChain) ? buildChainNode(v, diff, chainLayers, true) : getSimpleTerm(v, diff, true);
                const Lo = (!chainTop || bothChain) ? buildChainNode(v, diff, 1, true) : getSimpleTerm(v, diff, true);

                const expr = `(${Hi.expr})/(${Lo.expr})`;
                const tex = `\\frac{${Hi.tex}}{${Lo.tex}}`;
                const dExpr = `((${Hi.dExpr})*(${Lo.expr}) - (${Hi.expr})*(${Lo.dExpr}))/((${Lo.expr})^2)`;
                const term1 = multiplyParts(Hi.dParts, Lo.parts);
                const term2 = multiplyParts(Hi.parts, Lo.dParts);
                const numParts = combineSameTex(subParts(term1, term2));
                const numTex = partsToTex(numParts);
                const finalTex = `\\frac{${numTex}}{\\left(${Lo.tex}\\right)^2}`;

                const steps = [
                    `Use the Quotient Rule together with the Chain Rule: $ \\frac{d}{d${v}}\\left[\\frac{\\text{Hi}}{\\text{Lo}}\\right] = \\frac{\\text{dHi}\\cdot\\text{Lo} - \\text{Hi}\\cdot\\text{dLo}}{\\text{Lo}^2} $`,
                    `Identify $ \\text{Hi} = ${Hi.tex} $ and $ \\text{Lo} = ${Lo.tex} $`,
                    `Differentiate each part (applying the Chain Rule where needed): $ \\text{dHi} = ${partsToTex(Hi.dParts)} $ and $ \\text{dLo} = ${partsToTex(Lo.dParts)} $`,
                    `Form the numerator: $ \\text{dHi}\\cdot\\text{Lo} - \\text{Hi}\\cdot\\text{dLo} = ${numTex} $`,
                    `Final Answer: $ ${finalTex} $`
                ];
                return { expr, tex, dExpr, steps, rules: ['combined'] };
            }

            if (pattern === 'chain_product') {
                let uNode = getSimpleTerm(v, diff, true);
                let wNode = getSimpleTerm(v, diff, true);
                let tries = 0;
                while (uNode.type === wNode.type && tries++ < 5) wNode = getSimpleTerm(v, diff, true);

                const prodExpr = `(${uNode.expr})*(${wNode.expr})`;
                const prodTex = `\\left(${uNode.tex}\\right)\\left(${wNode.tex}\\right)`;
                const dProdExpr = `(${uNode.dExpr})*(${wNode.expr}) + (${uNode.expr})*(${wNode.dExpr})`;
                const dProdParts = combineSameTex(addParts(
                    multiplyParts(uNode.dParts, wNode.parts),
                    multiplyParts(uNode.parts, wNode.dParts)
                ));

                const innerNode = {
                    expr: prodExpr,
                    tex: prodTex,
                    dExpr: dProdExpr,
                    parts: [createPart(1, 1, prodTex)],
                    dParts: dProdParts,
                    type: 'product'
                };
                const oType = pickChainOuterType(innerNode, null, v, true);
                const outer = applySingleChainLayer(innerNode, oType, v, diff);

                const steps = [
                    `Use the Chain Rule with an inner Product Rule: $ \\frac{d}{d${v}}[f(u)] = f'(u) \\cdot u' $`,
                    `The inner function is $ u = ${prodTex} $`,
                    `Apply the Product Rule to find $ u' = ${partsToTex(dProdParts)} $`,
                    `Multiply by the outer derivative $ f'(u) = ${partsToTex(outer.dOuterParts)} $`,
                    `Final Answer (Combine and Simplify): $ ${partsToTex(outer.dParts)} $`
                ];
                return { expr: outer.expr, tex: outer.tex, dExpr: outer.dExpr, steps, rules: ['combined'] };
            }

            if (pattern === 'chain_quotient') {
                const Hi = getSimpleTerm(v, diff, true);
                let Lo = getSimpleTerm(v, diff, true);
                let tries = 0;
                while (Hi.type === Lo.type && tries++ < 4) Lo = getSimpleTerm(v, diff, true);

                const quotExpr = `(${Hi.expr})/(${Lo.expr})`;
                const quotTex = `\\frac{${Hi.tex}}{${Lo.tex}}`;
                const dQuotExpr = `((${Hi.dExpr})*(${Lo.expr}) - (${Hi.expr})*(${Lo.dExpr}))/((${Lo.expr})^2)`;
                const qNumParts = combineSameTex(subParts(
                    multiplyParts(Hi.dParts, Lo.parts),
                    multiplyParts(Hi.parts, Lo.dParts)
                ));
                const dQuotTex = `\\frac{${partsToTex(qNumParts)}}{\\left(${Lo.tex}\\right)^2}`;

                const innerNode = {
                    expr: quotExpr,
                    tex: quotTex,
                    dExpr: dQuotExpr,
                    parts: [createPart(1, 1, quotTex)],
                    dParts: [createPart(1, 1, `\\left(${dQuotTex}\\right)`)],
                    type: 'quotient'
                };
                const oType = pickChainOuterType(innerNode, null, v, true);
                const outer = applySingleChainLayer(innerNode, oType, v, diff);

                const steps = [
                    `Use the Chain Rule with an inner Quotient Rule: $ \\frac{d}{d${v}}[f(u)] = f'(u) \\cdot u' $`,
                    `The inner function is $ u = ${quotTex} $`,
                    `Apply the Quotient Rule to find $ u' = ${dQuotTex} $`,
                    `Multiply by the outer derivative $ f'(u) = ${partsToTex(outer.dOuterParts)} $`,
                    `Final Answer (Combine and Simplify): $ ${partsToTex(outer.dParts)} $`
                ];
                return { expr: outer.expr, tex: outer.tex, dExpr: outer.dExpr, steps, rules: ['combined'] };
            }

            // quotient_product: (A * B) / C (optionally with a 1-layer chain node on very hard)
            const useChain = diff === 'very hard' && rnd(0, 1) === 1;
            const A = useChain ? buildChainNode(v, diff, 1, true) : getSimpleTerm(v, diff, true);
            const B = getSimpleTerm(v, diff, true);
            const C = getSimpleTerm(v, diff, true);

            const hiExpr = `(${A.expr})*(${B.expr})`;
            const hiTex = `\\left(${A.tex}\\right)\\left(${B.tex}\\right)`;
            const dHiExpr = `(${A.dExpr})*(${B.expr}) + (${A.expr})*(${B.dExpr})`;
            const dHiParts = combineSameTex(addParts(
                multiplyParts(A.dParts, B.parts),
                multiplyParts(A.parts, B.dParts)
            ));

            const expr = `(${hiExpr})/(${C.expr})`;
            const tex = `\\frac{${hiTex}}{${C.tex}}`;
            const dExpr = `((${dHiExpr})*(${C.expr}) - (${hiExpr})*(${C.dExpr}))/((${C.expr})^2)`;

            const hiParts = multiplyParts(A.parts, B.parts);
            const term1 = multiplyParts(dHiParts, C.parts);
            const term2 = multiplyParts(hiParts, C.dParts);
            const numParts = combineSameTex(subParts(term1, term2));
            const numTex = partsToTex(numParts);
            const finalTex = `\\frac{${numTex}}{\\left(${C.tex}\\right)^2}`;

            const steps = [
                `Use the Quotient Rule and Product Rule${useChain ? ' (with Chain Rule)' : ''}: $ \\frac{d}{d${v}}\\left[\\frac{\\text{Hi}}{\\text{Lo}}\\right] = \\frac{\\text{dHi}\\cdot\\text{Lo} - \\text{Hi}\\cdot\\text{dLo}}{\\text{Lo}^2} $`,
                `Identify $ \\text{Hi} = ${hiTex} $ and $ \\text{Lo} = ${C.tex} $`,
                `Use the Product Rule on $ \\text{Hi} $: $ \\text{dHi} = ${partsToTex(dHiParts)} $, and $ \\text{dLo} = ${partsToTex(C.dParts)} $`,
                `Form the numerator: $ \\text{dHi}\\cdot\\text{Lo} - \\text{Hi}\\cdot\\text{dLo} = ${numTex} $`,
                `Final Answer: $ ${finalTex} $`
            ];
            return { expr, tex, dExpr, steps, rules: ['combined'] };
        }
    }
};

function getCorrectTex(steps, expr, v) {
    if (steps && steps.length > 0) {
        const lastStep = steps[steps.length - 1];
        const match = lastStep.match(/\$([^\$]+)\$/);
        if (match) return match[1].trim();
    }
    try {
        return math.derivative(expr, v).toTex();
    } catch(e) {
        return '0';
    }
}

function areDerivativesEquivalent(exprA, exprB, varName) {
    try {
        const cA = math.compile(exprA);
        const cB = math.compile(exprB);
        const pts = [0.23, 0.47, 0.81, 1.37, 2.19, 2.83];
        let usable = 0;
        for (const x of pts) {
            let a, b;
            try {
                a = cA.evaluate({ [varName]: x });
                b = cB.evaluate({ [varName]: x });
            } catch (e) { continue; }
            if (typeof a !== 'number' || typeof b !== 'number' || !isFinite(a) || !isFinite(b)) continue;
            usable++;
            if (Math.abs(a - b) > 1e-5 * Math.max(1, Math.abs(b))) return false;
        }
        return usable >= 2;
    } catch (e) {
        return false;
    }
}

function exprToCleanTex(exprStr) {
    try {
        let t = math.parse(exprStr).toTex({ parenthesis: 'auto' });
        t = t.replace(/\\log/g, '\\ln').replace(/\\mathrm\{([^}]+)\}/g, '$1');
        return t;
    } catch (e) {
        return null;
    }
}

function getSafeSimplifiedTex(correctExpr, varName, correctTex) {
    try {
        const simpNode = math.simplify(correctExpr);
        const simpStr = simpNode.toString();
        if (!areDerivativesEquivalent(simpStr, correctExpr, varName)) return null;
        const simpTex = exprToCleanTex(simpStr);
        if (!simpTex || simpTex === correctTex || simpTex.length >= correctTex.length) return null;
        return simpTex;
    } catch (e) {
        return null;
    }
}

function generateMistakeCandidates(expr, correctExpr, rule, varName) {
    const out = [];
    const pushExpr = (exprStr, label) => {
        if (!exprStr) return;
        try {
            const node = math.parse(exprStr);
            const code = node.compile();
            let ok = 0;
            for (const x of [0.31, 0.73, 1.41, 2.13]) {
                try {
                    const val = code.evaluate({ [varName]: x });
                    if (typeof val === 'number' && isFinite(val)) ok++;
                } catch (e) { }
            }
            if (ok < 2) return;
            const tex = exprToCleanTex(exprStr);
            if (tex) out.push({ expr: exprStr, tex, source: 'mistake', label });
        } catch (e) { }
    };

    try {
        const ast = math.parse(expr);
        const dStr = (node) => math.derivative(node, varName).toString();

        // Product / Combined-Product mistakes: f'g', f'g - fg', f'g, fg'
        if (ast.isOperatorNode && ast.op === '*') {
            const [A, B] = ast.args;
            const dA = dStr(A), dB = dStr(B);
            const sA = A.toString(), sB = B.toString();
            pushExpr(`(${dA})*(${dB})`, 'product_fprime_gprime');
            pushExpr(`(${dA})*(${sB}) - (${sA})*(${dB})`, 'product_sign');
            pushExpr(`(${dA})*(${sB})`, 'product_one_term_1');
            pushExpr(`(${sA})*(${dB})`, 'product_one_term_2');
        }

        // Quotient / Combined-Quotient mistakes: swapped numerator, unsquared denom, f'/g'
        if (ast.isOperatorNode && ast.op === '/') {
            const [Hi, Lo] = ast.args;
            const dHi = dStr(Hi), dLo = dStr(Lo);
            const sHi = Hi.toString(), sLo = Lo.toString();
            pushExpr(`((${sHi})*(${dLo}) - (${dHi})*(${sLo})) / ((${sLo})^2)`, 'quotient_swapped');
            pushExpr(`((${dHi})*(${sLo}) - (${sHi})*(${dLo})) / (${sLo})`, 'quotient_no_sq');
            pushExpr(`(${dHi}) / (${dLo})`, 'quotient_fprime_over_gprime');
            pushExpr(`((${dHi})*(${sLo}) + (${sHi})*(${dLo})) / ((${sLo})^2)`, 'quotient_plus');
        }

        // Chain mistakes: forgot inner derivative, inner derivative only, wrong inner constant
        if (rule === 'chain' || rule === 'combined') {
            if (ast.isFunctionNode && ast.args.length === 1) {
                const fn = ast.fn.name;
                const inner = ast.args[0];
                const sIn = inner.toString();
                const dIn = dStr(inner);
                if (fn === 'log') {
                    pushExpr(`1/(${sIn})`, 'chain_forgot_inner_ln');
                    pushExpr(`1/${varName}`, 'chain_wrong_const_ln');
                    pushExpr(`-(${correctExpr})`, 'chain_sign');
                } else if (fn === 'sin') {
                    pushExpr(`cos(${sIn})`, 'chain_forgot_inner_sin');
                    pushExpr(`-cos(${sIn})*(${dIn})`, 'chain_sign_sin');
                } else if (fn === 'cos') {
                    pushExpr(`-sin(${sIn})`, 'chain_forgot_inner_cos');
                    pushExpr(`sin(${sIn})*(${dIn})`, 'chain_sign_cos');
                } else if (fn === 'exp') {
                    pushExpr(`exp(${sIn})`, 'chain_forgot_inner_exp');
                    pushExpr(`(${sIn})*exp(${sIn})`, 'chain_wrong_factor_exp');
                } else if (fn === 'sqrt') {
                    pushExpr(`1/(2*sqrt(${sIn}))`, 'chain_forgot_inner_sqrt');
                }
                pushExpr(dIn, 'chain_inner_only');
            } else if (ast.isOperatorNode && ast.op === '^') {
                const [base, expNode] = ast.args;
                const sB = base.toString(), sE = expNode.toString();
                if (sB === 'e') {
                    pushExpr(`e^(${sE})`, 'chain_forgot_inner_e');
                    pushExpr(dStr(expNode), 'chain_inner_only_e');
                } else {
                    pushExpr(`(${sE})*(${sB})^((${sE}) - 1)`, 'chain_forgot_inner_pow');
                    pushExpr(`(${sB})^((${sE}) - 1)*(${dStr(base)})`, 'chain_forgot_exp_mult');
                    pushExpr(dStr(base), 'chain_inner_only_pow');
                }
            }
        }

        // Power / Basic mistakes: wrong exponent, forgot to multiply by exponent, constant not zero
        if (rule === 'basic') {
            pushExpr(`(${correctExpr}) + 1`, 'basic_const_nonzero');
            pushExpr(`(${correctExpr}) * ${varName}`, 'basic_wrong_exp');
            pushExpr(`-(${correctExpr})`, 'basic_sign');
            pushExpr(`(${correctExpr}) / ${varName}`, 'basic_extra_drop');
        }
    } catch (e) { }

    // Universal safe calculus-family mistakes (sign flip, missing factor of 2 or 1/2, +1)
    pushExpr(`-(${correctExpr})`, 'sign_flip');
    pushExpr(`(${correctExpr}) + 1`, 'const_not_zero');
    pushExpr(`(${correctExpr}) - 1`, 'const_shift');
    return out;
}

function generateDistractors(rule, varName, difficulty, correctTex, count = 4, expr = null, correctExpr = null) {
    const chosen = [];
    const isDup = (candExpr, candTex) => {
        if (candTex === correctTex) return true;
        if (correctExpr && areDerivativesEquivalent(candExpr, correctExpr, varName)) return true;
        for (const prev of chosen) {
            if (prev.tex === candTex) return true;
            if (areDerivativesEquivalent(candExpr, prev.expr, varName)) return true;
        }
        return false;
    };

    // 1. Mistake-based distractors from the problem's own pieces
    if (expr && correctExpr) {
        const candidates = generateMistakeCandidates(expr, correctExpr, rule, varName);
        for (const cand of candidates) {
            if (chosen.length >= count) break;
            if (!isDup(cand.expr, cand.tex)) {
                chosen.push(cand);
            }
        }
    }

    // 2. Fallback: scaled copies of the same-family derivative (never unrelated function families)
    let mult = 2;
    while (chosen.length < count && mult <= 8) {
        const fbExpr = `(${mult})*(${correctExpr || '1'})`;
        const fbTex = `${mult}\\left(${correctTex}\\right)`;
        if (!isDup(fbExpr, fbTex)) {
            chosen.push({ expr: fbExpr, tex: fbTex, source: 'fallback', label: 'scaled_copy' });
        }
        mult++;
    }
    let bump = 2;
    while (chosen.length < count && bump <= 10) {
        const fbExpr = `(${correctExpr || '0'}) + ${bump}`;
        const fbTex = `${correctTex} + ${bump}`;
        if (!isDup(fbExpr, fbTex)) {
            chosen.push({ expr: fbExpr, tex: fbTex, source: 'fallback', label: 'const_bump' });
        }
        bump++;
    }

    return chosen.slice(0, count);
}

function generateQuizOptions(rule, varName, difficulty, correctTex, expr = null, correctExpr = null) {
    // ~1 in 8 (12.5%) of the time, "None of the above" (E) is the correct answer by design
    const isNoneCorrect = (rnd(0, 7) === 0);
    const distractors = generateDistractors(rule, varName, difficulty, correctTex, 4, expr, correctExpr);
    
    let options = [];
    let correctOptionId = 'E';
    
    if (isNoneCorrect) {
        options = [
            { id: 'A', text: distractors[0].tex, expr: distractors[0].expr, source: distractors[0].source, isNone: false },
            { id: 'B', text: distractors[1].tex, expr: distractors[1].expr, source: distractors[1].source, isNone: false },
            { id: 'C', text: distractors[2].tex, expr: distractors[2].expr, source: distractors[2].source, isNone: false },
            { id: 'D', text: distractors[3].tex, expr: distractors[3].expr, source: distractors[3].source, isNone: false },
            { id: 'E', text: 'None of the above', expr: null, source: 'none', isNone: true }
        ];
        correctOptionId = 'E';
    } else {
        const letters = ['A', 'B', 'C', 'D'];
        const correctLetter = letters[rnd(0, 3)];
        let dIdx = 0;
        
        for (let l of letters) {
            if (l === correctLetter) {
                options.push({ id: l, text: correctTex, expr: correctExpr, source: 'correct', isNone: false });
            } else {
                const d = distractors[dIdx++];
                options.push({ id: l, text: d.tex, expr: d.expr, source: d.source, isNone: false });
            }
        }
        options.push({ id: 'E', text: 'None of the above', expr: null, source: 'none', isNone: true });
        correctOptionId = correctLetter;
    }
    
    return {
        options,
        correctOptionId,
        isNoneCorrect,
        correctTex,
        mistakeCount: distractors.filter(d => d.source === 'mistake').length,
        fallbackCount: distractors.filter(d => d.source === 'fallback').length
    };
}

function buildMappedHints(prob) {
    const m = prob.ruleMeta || {};
    const v = prob.varName || 'x';
    const rawSteps = prob.steps || [];
    const hints = [];

    if (prob.rule === 'quotient' && m.hi && m.lo) {
        hints.push(`Let $ \\text{Hi} = ${m.hi} $ and $ \\text{Lo} = ${m.lo} $. Then by the Quotient Rule, $ \\frac{d}{d${v}}\\left[\\frac{\\text{Hi}}{\\text{Lo}}\\right] = \\frac{\\text{Hi}' \\cdot \\text{Lo} - \\text{Hi} \\cdot \\text{Lo}'}{\\text{Lo}^2} $.`);
    } else if (prob.rule === 'product' && m.pieceA && m.pieceB) {
        hints.push(`Let $ A = ${m.pieceA} $ and $ B = ${m.pieceB} $. Then by the Product Rule, $ \\frac{d}{d${v}}[A \\cdot B] = A' \\cdot B + A \\cdot B' $.`);
    } else if (prob.rule === 'combined' && m.hi && m.lo) {
        hints.push(`Let $ \\text{Hi} = ${m.hi} $ and $ \\text{Lo} = ${m.lo} $. Apply the Quotient Rule $ \\frac{\\text{Hi}' \\cdot \\text{Lo} - \\text{Hi} \\cdot \\text{Lo}'}{\\text{Lo}^2} $, using the Chain/Product Rule inside the pieces.`);
    } else if (prob.rule === 'combined' && m.pieceA && m.pieceB) {
        hints.push(`Let $ A = ${m.pieceA} $ and $ B = ${m.pieceB} $. Apply the Product Rule $ A' \\cdot B + A \\cdot B' $, and use the Chain Rule on any composite factor.`);
    } else if (prob.rule === 'chain' && rawSteps.length > 0) {
        hints.push(`Apply the Chain Rule ($ \\frac{d}{d${v}}[f(u)] = f'(u) \\cdot u' $) to $ ${m.rawTex || ''} $: differentiate the outer function first, keeping the inner expression unchanged, then multiply by the inner derivative.`);
    } else if (rawSteps.length > 0) {
        hints.push(rawSteps[0]);
    }

    // Add intermediate setup/derivative steps without giving away the final answer line
    for (let i = 1; i < rawSteps.length - 1; i++) {
        const st = rawSteps[i];
        if (!st || /^Identify\s/.test(st)) continue;
        hints.push(st);
    }

    if (hints.length === 0) {
        hints.push(`Differentiate term by term using standard derivative rules.`);
    }
    return hints;
}

function analyzeProblemStructure(gen, rule, v) {
    const stepsText = (gen.steps || []).join(' ');
    const subRules = [];
    if (/Product Rule/i.test(stepsText)) subRules.push('product');
    if (/Quotient Rule/i.test(stepsText)) subRules.push('quotient');
    if (/Chain Rule/i.test(stepsText)) subRules.push('chain');

    let pieceA = null, pieceB = null, hi = null, lo = null;
    for (const st of (gen.steps || [])) {
        const abM = st.match(/Identify\s+\$\s*A\s*=\s*([^$]+?)\s*\$\s*and\s*\$\s*B\s*=\s*([^$]+?)\s*\$/);
        if (abM) { pieceA = abM[1].trim(); pieceB = abM[2].trim(); }
        const hlM = st.match(/Identify(?:\s+numerator)?\s+\$\s*\\text\{Hi\}\s*=\s*([^$]+?)\s*\$\s*and(?:\s+denominator)?\s+\$\s*\\text\{Lo\}\s*=\s*([^$]+?)\s*\$/);
        if (hlM) { hi = hlM[1].trim(); lo = hlM[2].trim(); }
    }
    return { rule, subRules, pieceA, pieceB, hi, lo, v, rawTex: gen.tex };
}

function buildRuleIdNudge(chosenRule, prob) {
    const m = prob.ruleMeta || { rule: prob.rule, subRules: [] };
    const chosenLabel = RULE_LABELS[chosenRule] || chosenRule;
    if (prob.rule === 'combined') {
        if (m.subRules.includes(chosenRule)) {
            const other = m.subRules.find(r => r !== chosenRule);
            if (chosenRule === 'product' && other === 'chain') {
                return `${chosenLabel} is part of it, because there is a product of two factors — but look closely inside the factors. Is there a nested function that needs another rule too?`;
            }
            if (chosenRule === 'quotient' && other === 'chain') {
                return `${chosenLabel} is part of it, because there is a fraction — but look inside the numerator or denominator. Is there a nested function that needs another rule too?`;
            }
            if (chosenRule === 'chain' && (other === 'product' || other === 'quotient')) {
                return `${chosenLabel} is part of it for the outer/inner composition — but look at how the pieces inside are combined. Is there a second rule needed too?`;
            }
            return `${chosenLabel} is part of this problem, but it is not enough on its own. Look for a second rule you also need.`;
        }
        return `${chosenLabel} alone won't handle all of this expression — look at both the overall structure and what is nested inside.`;
    }
    if (prob.rule === 'basic') {
        return `You don't need ${chosenLabel} here — each term can be differentiated directly term-by-term after any basic rule.`;
    }
    if (prob.rule === 'product') {
        if (chosenRule === 'combined') return `Look at each factor separately: neither factor has a composite inside that requires a second rule. A single rule handles this.`;
        return `Look at how the two functions of $${prob.varName}$ are joined: they are multiplied together as two factors.`;
    }
    if (prob.rule === 'quotient') {
        if (chosenRule === 'combined') return `Look at the numerator and denominator separately: each can be differentiated directly without a second rule. A single rule handles this.`;
        return `Notice this expression is a fraction with $${prob.varName}$ in both the numerator and the denominator.`;
    }
    if (prob.rule === 'chain') {
        if (chosenRule === 'product') return `Look at how the pieces are connected: one function is nested inside another rather than two separate factors multiplied together.`;
        if (chosenRule === 'combined') return `There is no separate product or quotient outside — only a composite (nested) function. One rule handles it.`;
        return `Look for an outer function with another expression of $${prob.varName}$ nested inside it.`;
    }
    return `Look closely at the overall structure of the expression and try again.`;
}

function buildRuleIdReveal(prob) {
    const m = prob.ruleMeta || { rule: prob.rule, subRules: [] };
    const correctLabel = RULE_LABELS[prob.rule] || prob.rule;
    let detail = '';
    if (prob.rule === 'combined') {
        const names = m.subRules.map(r => RULE_LABELS[r] || r);
        if (m.pieceA && m.pieceB) {
            detail = `This is a product of $${m.pieceA}$ and $${m.pieceB}$, and at least one factor also requires the Chain Rule — so it needs <strong>${correctLabel}</strong>.`;
        } else if (m.hi && m.lo) {
            detail = `This is a quotient of $${m.hi}$ over $${m.lo}$ combined with ${names.filter(n => n !== 'Quotient Rule').join(' and ') || 'another rule'} — so it needs <strong>${correctLabel}</strong>.`;
        } else if (names.length >= 2) {
            detail = `This expression requires ${names.join(' together with ')} — so it needs <strong>${correctLabel}</strong>.`;
        } else {
            detail = `This expression combines multiple differentiation rules — so it needs <strong>${correctLabel}</strong>.`;
        }
    } else if (prob.rule === 'product' && m.pieceA && m.pieceB) {
        detail = `This is a product of two factors, $${m.pieceA}$ and $${m.pieceB}$, each differentiated with basic rules — so use <strong>${correctLabel}</strong>.`;
    } else if (prob.rule === 'quotient' && m.hi && m.lo) {
        detail = `This is a quotient with numerator $${m.hi}$ and denominator $${m.lo}$, each differentiated with basic rules — so use <strong>${correctLabel}</strong>.`;
    } else if (prob.rule === 'chain') {
        detail = `One function is nested inside another ($${m.rawTex}$), with no separate product or quotient outside — so use <strong>${correctLabel}</strong>.`;
    } else {
        detail = `Each term in $${m.rawTex}$ can be differentiated directly using power, exponential, trig, or log rules — so use <strong>${correctLabel}</strong>.`;
    }
    return `The rule here is <strong>${escapeHtml(correctLabel)}</strong>.<div class="rule-explain-detail">${renderInlineMath(detail)}</div>`;
}

function collectFreeSymbols(node) {
    const syms = new Set();
    const CONSTANTS = new Set(['e', 'pi', 'i', 'Infinity', 'NaN']);
    node.traverse((n, path, parent) => {
        if (n.isSymbolNode) {
            if (parent && parent.isFunctionNode && path === 'fn') return;
            if (!CONSTANTS.has(n.name)) syms.add(n.name);
        }
    });
    return Array.from(syms);
}

function generateProblem(retries = 20) {
    if (retries <= 0) {
        return {
            expr: '0',
            tex: '\\text{Error generating problem. Please click Next Problem.}',
            steps: [],
            correctExpr: '0',
            correctTex: '0',
            varName: 'x',
            rule: 'basic',
            quizData: {
                options: [
                    { id: 'A', text: '0', isNone: false },
                    { id: 'B', text: '1', isNone: false },
                    { id: 'C', text: '-1', isNone: false },
                    { id: 'D', text: '2', isNone: false },
                    { id: 'E', text: 'None of the above', isNone: true }
                ],
                correctOptionId: 'A',
                isNoneCorrect: false,
                correctTex: '0'
            }
        };
    }
    const activeRules = Object.keys(state.rules).filter(r => state.rules[r]);
    if (activeRules.length === 0) return null;
    
    const rule = activeRules[rnd(0, activeRules.length - 1)];
    const v = getVar();
    const notation = getNotation(v);
    const activeDiffs = getSelectedDifficulties();
    const diff = activeDiffs[rnd(0, activeDiffs.length - 1)];
    
    let gen;
    try {
        gen = generators[rule].generate(v, diff);
    } catch(e) {
        console.error("Generator error", e);
        return generateProblem(retries - 1);
    }
    
    const { expr, tex, steps } = gen;
    
    let correctDerivativeNode;
    try {
        correctDerivativeNode = math.derivative(expr, v);
    } catch(e) {
        console.error("Failed to differentiate", expr, e);
        return generateProblem(retries - 1);
    }
    
    let displayTex, promptTop = '', promptBottom = '', formulaTex = tex;
    if (state.mode === 'ruleIdentification') {
        if (notation.type === 'd') {
            formulaTex = `${notation.str}\\left[ ${tex} \\right]`;
            displayTex = `\\text{For } ${formulaTex}\\text{, which rule does this need?}`;
            promptTop = 'Which rule does this derivative need?';
        } else {
            formulaTex = `${notation.str} = ${tex}`;
            displayTex = `\\text{If } ${formulaTex}\\text{, which rule does this need?}`;
            promptTop = 'Which rule does this function need to differentiate?';
        }
    } else {
        if (notation.type === 'd') {
            formulaTex = `${notation.str}\\left[ ${tex} \\right]`;
            displayTex = formulaTex;
            promptTop = 'Evaluate the derivative:';
        } else {
            formulaTex = `${notation.str} = ${tex}`;
            displayTex = `\\text{If } ${formulaTex}\\text{, what is } ${notation.derivStr}\\text{?}`;
            promptBottom = `Find $ ${notation.derivStr} $.`;
        }
    }
    
    const correctTex = getCorrectTex(steps, expr, v);
    const ruleMeta = analyzeProblemStructure(gen, rule, v);
    
    const prob = {
        expr,
        tex: displayTex,
        formulaTex,
        promptTop,
        promptBottom,
        steps,
        correctExpr: correctDerivativeNode.toString(),
        correctTex,
        varName: v,
        rule,
        difficulty: diff,
        ruleMeta,
        rules: gen.rules || [rule]
    };
    prob.hints = buildMappedHints(prob);
    prob.simplifiedTex = getSafeSimplifiedTex(prob.correctExpr, v, correctTex);
    prob.quizData = generateQuizOptions(rule, v, diff, correctTex, expr, prob.correctExpr);
    return prob;
}

// Answer Normalization & Equivalence Checking
function normalizeAnswer(s, varName) {
    if (!s) return '';
    let str = s.toLowerCase().trim();
    
    // Strip leading "dy/dx =", "y' =", "f'(x) =", "d/dx [...] =" prefix
    str = str.replace(/^(?:d[a-z]\/d[a-z]|[a-z]'\([a-z]\)|[a-z]'|[a-z]\([a-z]\))\s*=\s*/i, '');
    if (str.includes('=')) {
        str = str.split('=').pop().trim();
    }
    
    // Strip LaTeX left/right delimiters
    str = str.replace(/\\left|\\right/g, '');
    
    // Replace \cdot with *
    str = str.replace(/\\cdot/g, '*');
    
    // Convert LaTeX fractions \frac{a}{b} -> ((a)/(b))
    str = str.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '(($1)/($2))');
    
    // Convert LaTeX square roots \sqrt{a} -> sqrt(a)
    str = str.replace(/\\sqrt\{([^}]*)\}/g, 'sqrt($1)');
    
    // Convert curly brace exponents x^{2} -> x^(2)
    str = str.replace(/\^\{([^}]+)\}/g, '^($1)');
    
    // Convert square brackets [ ... ] to parentheses ( ... )
    str = str.replace(/\[/g, '(').replace(/\]/g, ')');
    
    // Strip leading backslashes on standard math functions and constants
    str = str.replace(/\\(sin|cos|tan|sec|csc|cot|log|ln|exp|sqrt|pi)/g, '$1');
    
    // Replace ln with log
    str = str.replace(/\bln\b/g, 'log');
    
    // Convert sin^2(x) -> sin(x)^2, etc.
    str = str.replace(/\b(sin|cos|tan|sec|csc|cot)\^([0-9]+)\s*\(([^)]+)\)/g, '$1($3)^$2');
    str = str.replace(/\b(sin|cos|tan|sec|csc|cot)\^([0-9]+)\s*([a-z0-9]+)/g, '$1($3)^$2');
    
    // Convert "cos x" -> "cos(x)"
    str = str.replace(/\b(sin|cos|tan|sec|csc|cot|log|exp)\s+([a-z0-9]+)/g, '$1($2)');
    
    // Insert * between a number, a single variable or ) and a following function name, e^ or (
    str = str.replace(/([0-9\)]|\b[a-z]\b)\s*(sin|cos|tan|sec|csc|cot|log|exp)\b/g, '$1*$2');
    str = str.replace(/([0-9\)]|\b[a-z]\b)\s*(e\^)/g, '$1*$2');
    str = str.replace(/([0-9\)]|\b[a-z]\b)\s*\(/g, '$1*(');
    
    // Insert * after ) before a letter or digit
    str = str.replace(/\)\s*([0-9a-z])/g, ')*$1');
    
    // Insert * between number and letter: e.g. 2x -> 2*x
    str = str.replace(/([0-9])\s*([a-z])/g, '$1*$2');
    
    return str;
}

function checkEquivalence(userExprStr, correctExprStr, varName) {
    const normalizedUser = normalizeAnswer(userExprStr, varName);
    let userNode;
    try {
        userNode = math.parse(normalizedUser);
    } catch (e) {
        return { isCorrect: false, error: 'parse_error' };
    }

    // F4: Detect standalone + C / c when problem variable is not c
    if (varName.toLowerCase() !== 'c') {
        const freeSyms = collectFreeSymbols(userNode);
        if (freeSyms.includes('c')) {
            return {
                isCorrect: false,
                error: 'has_constant_c',
                message: "Derivatives don't have a + C. That is only for antiderivatives. Check the rest of your answer."
            };
        }
    }
    
    try {
        const correctNode = math.parse(correctExprStr);
        
        const userCode = userNode.compile();
        const correctCode = correctNode.compile();
        
        const testPoints = [0.1, 0.3, 0.5, 0.7, 1.23, 2.71, 3.14];
        let usablePoints = 0;
        
        for (let x of testPoints) {
            const scope = { [varName]: x };
            let uVal, cVal;
            try {
                cVal = correctCode.evaluate(scope);
                uVal = userCode.evaluate(scope);
            } catch(e) {
                continue;
            }
            
            // Skip point if correct value is not finite or is NaN
            if (typeof cVal !== 'number' || isNaN(cVal) || !isFinite(cVal)) {
                continue;
            }
            
            // If user's value is NaN or not finite, fail immediately
            if (typeof uVal !== 'number' || isNaN(uVal) || !isFinite(uVal)) {
                return { isCorrect: false };
            }
            
            // Relative error comparison: Math.abs(u - c) <= 1e-6 * Math.max(1, Math.abs(c))
            const diff = Math.abs(uVal - cVal);
            const tol = 1e-6 * Math.max(1, Math.abs(cVal));
            if (diff > tol) {
                return { isCorrect: false };
            }
            usablePoints++;
        }
        
        if (usablePoints < 3) {
            return { isCorrect: false, error: 'eval_error' };
        }
        
        return { isCorrect: true };
    } catch(e) {
        return { isCorrect: false, error: 'eval_error' };
    }
}



function renderInlineMath(str) {
    if (!str) return '';
    return str.replace(/\$([^\$]+)\$/g, (_, m) => katex.renderToString(m.trim(), { throwOnError: false }));
}

window.updateLivePreview = function() {
    const inp = document.getElementById('answer-input');
    const prev = document.getElementById('live-preview');
    if (!inp || !prev) return;
    const raw = inp.value.trim();
    if (!raw) {
        prev.innerHTML = '';
        prev.classList.remove('visible');
        return;
    }
    try {
        const varName = (state.problem && state.problem.varName) || 'x';
        const norm = normalizeAnswer(raw, varName);
        const node = math.parse(norm);
        const tex = node.toTex({ parenthesis: 'auto' });
        prev.innerHTML = `<span class="live-preview-label">Parsed as:</span> ${katex.renderToString(tex, { throwOnError: false })}`;
        prev.classList.add('visible');
    } catch (e) {
        prev.innerHTML = `<span class="live-preview-label live-preview-pending">Typing&hellip;</span>`;
        prev.classList.add('visible');
    }
};

// Persistent header updater (F3: never re-fades or rebuilds header on clicks)
function ensureAppShell() {
    const app = document.getElementById('app');
    if (!app) return null;
    if (!document.getElementById('app-header')) {
        app.innerHTML = `
            <header id="app-header" class="header header-compact">
                <div class="header-title">
                    <h1>Derivative Practice</h1>
                    <p>Master power, product, quotient, chain, and combined rules</p>
                </div>
                <div class="header-stats-row">
                    <div class="score-board">
                        <div>Score: <span class="stats-value" id="hdr-score">0</span></div>
                        <div>Streak: <span class="stats-value" id="hdr-streak">0</span></div>
                        <div id="hdr-timer-wrap" style="display:none;">Time: <span class="stats-value" id="timer-display">0:00</span></div>
                    </div>
                    <div class="stats-board">
                        <div>Best: <span id="hdr-best">0</span></div>
                        <div>Max Streak: <span id="hdr-max-streak">0</span></div>
                        <div id="hdr-first-try-wrap" style="display:none;">First-Try: <span id="hdr-first-try">0/0</span></div>
                    </div>
                </div>
            </header>
            <div id="sr-status" class="sr-only" aria-live="polite" aria-atomic="true"></div>
            <div id="app-body"></div>
        `;
    }
    return document.getElementById('app-body');
}

function updateHeaderStats() {
    const sc = document.getElementById('hdr-score');
    if (sc) sc.textContent = String(state.score);
    const st = document.getElementById('hdr-streak');
    if (st) st.textContent = String(state.streak);
    const bs = document.getElementById('hdr-best');
    if (bs) bs.textContent = String(getModeBest());
    const ms = document.getElementById('hdr-max-streak');
    if (ms) ms.textContent = String(state.maxStreak);
    const ftWrap = document.getElementById('hdr-first-try-wrap');
    const ft = document.getElementById('hdr-first-try');
    if (ftWrap && ft) {
        ftWrap.style.display = state.totalSolved > 0 ? '' : 'none';
        ft.textContent = `${state.firstAttemptCorrect}/${state.totalSolved}`;
    }
    const tWrap = document.getElementById('hdr-timer-wrap');
    const tEl = document.getElementById('timer-display');
    if (tWrap && tEl) {
        tWrap.style.display = state.timerActive ? '' : 'none';
        if (state.timerActive) {
            const m = Math.floor(state.timeLeft / 60);
            const s = state.timeLeft % 60;
            tEl.textContent = `${m}:${s.toString().padStart(2, '0')}`;
            tEl.style.color = state.timeLeft <= 10 ? '#ef4444' : '';
        }
    }
}

// UI Rendering
function render() {
    const existingInput = document.getElementById('answer-input');
    if (existingInput && !state.waitingForNext && !state.focusPending) {
        state.currentInput = existingInput.value;
    }

    const xpNeeded = getXpForLevel(state.level);
    const xpPercent = Math.min(100, Math.floor((state.xp / xpNeeded) * 100));

    const body = ensureAppShell();
    if (!body) return;
    updateHeaderStats();

    const newProbFade = state.isNewProblem ? ' fade-in' : '';
    state.isNewProblem = false;

    const totalHints = (state.problem && state.problem.hints) ? state.problem.hints.length : 0;
    const hintsShown = state.solutionRevealed ? 0 : Math.min(state.stepsRevealed, totalHints);

    body.innerHTML = `
        ${state.mode === 'career' ? `
        <div class="xp-bar-container">
            <div class="xp-bar-fill" style="width: ${xpPercent}%"></div>
            <div class="xp-bar-text">Level ${state.level} &mdash; ${state.xp}/${xpNeeded} XP</div>
        </div>
        ` : ''}

        <main class="workspace-grid">
        <aside class="glass-card controls-sidebar">
            <div class="options-panel sidebar-options">
                <div class="options-section">
                    <h3>Mode</h3>
                    <div class="radio-group">
                        <label>
                            <input type="radio" name="mode" value="practice" ${state.mode === 'practice' ? 'checked' : ''} onchange="setMode('practice')">
                            Practice (Free Play)
                        </label>
                        <label>
                            <input type="radio" name="mode" value="quiz" ${state.mode === 'quiz' ? 'checked' : ''} onchange="setMode('quiz')">
                            Quiz (Multiple Choice)
                        </label>
                        <label>
                            <input type="radio" name="mode" value="career" ${state.mode === 'career' ? 'checked' : ''} onchange="setMode('career')">
                            Career (XP &amp; Levels)
                        </label>
                        <label>
                            <input type="radio" name="mode" value="timeAttack" ${state.mode === 'timeAttack' ? 'checked' : ''} onchange="setMode('timeAttack')">
                            Timed Mode
                        </label>
                        <label>
                            <input type="radio" name="mode" value="ruleIdentification" ${state.mode === 'ruleIdentification' ? 'checked' : ''} onchange="setMode('ruleIdentification')">
                            Rule Identification
                        </label>
                    </div>
                    <p class="mode-desc">${escapeHtml(MODE_DESCRIPTIONS[state.mode] || '')}</p>
                </div>
                <div class="options-section">
                    <h3>Rules</h3>
                    <div class="checkbox-group">
                        ${Object.keys(state.rules).map(rule => {
                            const reqLvl = RULE_REQS[rule] || 1;
                            const isLocked = state.mode === 'career' && state.level < reqLvl;
                            return `
                            <label class="${isLocked ? 'locked' : ''}" ${isLocked ? 'aria-disabled="true"' : ''}>
                                <input type="checkbox" id="rule-${rule}" ${state.rules[rule] && !isLocked ? 'checked' : ''} ${isLocked ? 'disabled aria-disabled="true"' : ''} onchange="toggleRule('${rule}')">
                                ${RULE_LABELS[rule] || rule} ${isLocked ? `<span class="rule-tag">(Lvl ${reqLvl})</span>` : ''}
                            </label>`;
                        }).join('')}
                    </div>
                    ${state.ruleError ? `<div id="rule-error" class="rule-error" role="alert">${escapeHtml(state.ruleError)}</div>` : ''}
                </div>
                <div class="options-section">
                    <h3>Difficulty</h3>
                    <div class="checkbox-group">
                        ${VALID_DIFFS.map(diff => {
                            const reqLvl = diff === 'medium' ? 3 : (diff === 'hard' ? 5 : (diff === 'very hard' ? 8 : 1));
                            const isLocked = state.mode === 'career' && state.level < reqLvl;
                            return `
                            <label class="${isLocked ? 'locked' : ''}" ${isLocked ? 'aria-disabled="true"' : ''}>
                                <input type="checkbox" name="difficulty" value="${diff}" ${state.difficulties[diff] && !isLocked ? 'checked' : ''} ${isLocked ? 'disabled aria-disabled="true"' : ''} onchange="toggleDifficulty('${diff}')">
                                ${diff.charAt(0).toUpperCase() + diff.slice(1)} ${isLocked ? `<span class="rule-tag">(Lvl ${reqLvl})</span>` : ''}
                            </label>`;
                        }).join('')}
                    </div>
                    ${state.diffError ? `<div id="diff-error" class="rule-error" role="alert">${escapeHtml(state.diffError)}</div>` : ''}
                </div>
                ${state.mode === 'practice' ? `
                <div class="options-section">
                    <h3>Practice Timer</h3>
                    <p class="timer-subdesc">Optional personal countdown during untimed Practice.</p>
                    <div class="timer-controls">
                        <label for="timer-input" class="sr-only">Practice timer duration in minutes (1 to 60)</label>
                        <input type="number" id="timer-input" aria-label="Practice timer minutes" min="1" max="60" placeholder="1-60m" value="${state.practiceTimeLimitMins || ''}">
                        <button class="btn btn-secondary btn-sm" onclick="startTimer()">Start</button>
                        ${state.timerActive ? `<button class="btn btn-ghost-danger btn-sm" onclick="stopTimer()">Stop</button>` : ''}
                    </div>
                    ${state.timerError ? `<div id="timer-error" class="timer-error">${escapeHtml(state.timerError)}</div>` : '<div id="timer-error" class="timer-error"></div>'}
                </div>
                ` : ''}
                ${state.pendingSettingsNote ? `<div class="pending-settings-note" role="status">${escapeHtml(state.pendingSettingsNote)}</div>` : ''}
            </div>
        </aside>

        <section class="practice-column">
        ${state.mode === 'timeAttack' && state.timeAttackReady ? `
        <div class="glass-card ta-ready-card">
            <h2>Timed Mode</h2>
            <p>You start with <strong>${TA_START_SECONDS / 60} minutes</strong>. Each correct answer adds bonus time based on the problem's difficulty:</p>
            <div class="ta-ready-bonus-table" aria-label="Timed Mode bonus time by difficulty">
                ${VALID_DIFFS.map(d => {
                    const label = d.charAt(0).toUpperCase() + d.slice(1);
                    const active = state.difficulties[d];
                    return `<div class="ta-ready-bonus-item${active ? ' is-active' : ''}">${label}<strong>+${TIME_ATTACK_BONUS[d]}s</strong></div>`;
                }).join('')}
            </div>
            <button class="btn btn-primary" id="btn-start-ta" onclick="startTimeAttack()">Start Timed Mode</button>
        </div>
        ` : state.gameOver ? `
        <div class="glass-card ta-gameover-card">
            <h2 class="ta-gameover-title${state.timeUp ? ' is-timeup' : ''}">${state.timeUp ? "TIME'S UP!" : (state.mode === 'timeAttack' ? "TIMED MODE ENDED" : "GAME OVER")}</h2>
            <div class="ta-summary-stats">
                <div><span class="ta-stat-label">Final Score</span><strong>${state.score}</strong></div>
                <div><span class="ta-stat-label">Round Best Streak</span><strong>${state.roundMaxStreak}</strong></div>
                <div><span class="ta-stat-label">All-Time Best</span><strong>${getModeBest()}</strong></div>
            </div>
            <button class="btn btn-primary ta-play-again-btn" onclick="restartGame()">Play Again</button>
            ${state.missedProblems.length > 0 ? `
            <div class="ta-misses">
                <h3>Review Missed Problems (${state.missedProblems.length})</h3>
                ${state.missedProblems.map((mp, idx) => `
                    <div class="ta-miss-item">
                        <div class="ta-miss-q">${idx + 1}. ${katex.renderToString(mp.tex, { throwOnError: false })}</div>
                        <div class="ta-miss-a">
                            <span class="ta-miss-yours">Yours: <code>${escapeHtml(mp.userAnswer)}</code></span>
                            <span class="ta-miss-correct">Answer: ${katex.renderToString(mp.correctTex, { throwOnError: false })}</span>
                        </div>
                        ${mp.steps && mp.steps.length > 0 ? `
                        <details class="ta-miss-steps">
                            <summary>Show worked steps</summary>
                            <div class="ta-miss-steps-body">
                                ${mp.steps.map(st => `<div class="step-item">${renderInlineMath(st)}</div>`).join('')}
                            </div>
                        </details>
                        ` : ''}
                    </div>
                `).join('')}
            </div>
            ` : `<p class="ta-perfect-msg">Perfect round &mdash; no missed problems!</p>`}
        </div>
        ` : `
        <div class="glass-card${newProbFade}">
            <div class="practice-area">
                <div class="problem-container">
                    ${state.problem && state.problem.promptTop ? `<div class="problem-prompt">${renderInlineMath(state.problem.promptTop)}</div>` : ''}
                    <div class="problem-formula-scroll" id="math-display" tabindex="0" aria-label="Math expression"></div>
                    ${state.problem && state.problem.promptBottom ? `<div class="problem-prompt">${renderInlineMath(state.problem.promptBottom)}</div>` : ''}
                </div>
                
                ${state.mode === 'ruleIdentification' ? `
                ${state.waitingForNext ? `
                <div class="submitted-answer-preview">
                    <span class="preview-label">Your Submitted Answer:</span>
                    <code class="preview-text">${escapeHtml(state.currentInput)}</code>
                </div>
                ` : ''}
                <div class="input-group tid-group" role="radiogroup" aria-label="Rule choices">
                    ${Object.keys(RULE_LABELS).map(r => `
                    <button type="button" role="radio" aria-checked="${state.selectedRule === r ? 'true' : 'false'}" aria-pressed="${state.selectedRule === r ? 'true' : 'false'}" class="btn tid-btn ${state.selectedRule === r ? 'selected' : ''}" onclick="selectRule('${r}')" ${state.waitingForNext ? 'disabled' : ''}>${RULE_LABELS[r]}</button>
                    `).join('')}
                </div>
                ` : state.mode === 'quiz' ? `
                ${state.waitingForNext ? `
                <div class="submitted-answer-preview">
                    <span class="preview-label">Your Submitted Answer:</span>
                    <code class="preview-text">${escapeHtml(state.currentInput)}</code>
                </div>
                ` : ''}
                <div class="quiz-options-container" role="radiogroup" aria-label="Answer choices">
                    ${state.problem && state.problem.quizData ? state.problem.quizData.options.map(opt => {
                        let isSelected = state.selectedQuizOption === opt.id;
                        let isCorrect = state.waitingForNext && opt.id === state.problem.quizData.correctOptionId;
                        let isWrongSelected = state.waitingForNext && isSelected && !isCorrect;
                        
                        let statusClass = '';
                        if (isCorrect) statusClass = 'correct-opt';
                        else if (isWrongSelected) statusClass = 'wrong-opt';
                        else if (isSelected) statusClass = 'selected-opt';
                        
                        return `
                        <button type="button"
                                role="radio"
                                aria-checked="${isSelected ? 'true' : 'false'}"
                                aria-pressed="${isSelected ? 'true' : 'false'}"
                                class="quiz-option-card ${statusClass}"
                                onclick="selectQuizOption('${opt.id}')"
                                ondblclick="selectQuizOption('${opt.id}'); handleSubmit();"
                                ${state.waitingForNext ? 'disabled' : ''}
                                id="quiz-opt-${opt.id}">
                            <span class="quiz-opt-letter">${opt.id}</span>
                            <div class="quiz-opt-body" id="quiz-opt-content-${opt.id}">
                                ${opt.isNone ? '<span class="none-of-above-text">None of the above</span>' : ''}
                            </div>
                            ${isCorrect ? '<span class="quiz-opt-badge check">✓</span>' : ''}
                            ${isWrongSelected ? '<span class="quiz-opt-badge cross">✗</span>' : ''}
                        </button>
                        `;
                    }).join('') : ''}
                </div>
                ${!state.waitingForNext ? `<p class="kbd-hint">Keys <code>A</code>&ndash;<code>E</code> or <code>1</code>&ndash;<code>5</code> to select, <code>Enter</code> to check.</p>` : ''}
                ` : `
                <div class="input-group">
                    ${state.waitingForNext ? `
                    <div class="submitted-answer-preview">
                        <span class="preview-label">Your Submitted Answer:</span>
                        <code class="preview-text">${escapeHtml(state.currentInput)}</code>
                    </div>
                    ` : ''}
                    <label for="answer-input" class="sr-only">Enter your derivative answer</label>
                    <input type="text"
                           id="answer-input"
                           aria-label="Enter your derivative answer"
                           placeholder="Type derivative (e.g. 6${(state.problem && state.problem.varName) || 'x'}^2 + cos(${(state.problem && state.problem.varName) || 'x'}))"
                           autocomplete="off"
                           autocapitalize="off"
                           autocorrect="off"
                           spellcheck="false"
                           value="${escapeHtml(state.currentInput || '')}"
                           ${state.waitingForNext ? 'readonly tabindex="-1"' : ''}
                           class="${state.waitingForNext ? 'input-success' : (state.feedbackClass === 'incorrect' ? 'input-error' : '')}" />
                    <div id="live-preview" class="live-preview" aria-live="polite"></div>
                    <details class="type-help">
                        <summary>How to type answers</summary>
                        <div class="type-help-grid">
                            <span><code>x^3</code> &rarr; power</span>
                            <span><code>sqrt(x)</code> &rarr; square root</span>
                            <span><code>e^(2x)</code> &rarr; exponential</span>
                            <span><code>ln(x)</code> &rarr; natural log</span>
                            <span><code>sin(x)</code>, <code>cos(x)</code> &rarr; trig</span>
                            <span><code>sec(x)^2</code> &rarr; secant squared</span>
                            <span><code>(3/4)*x^2</code> &rarr; fraction</span>
                            <span><code>pi</code>, <code>e</code> &rarr; constants</span>
                        </div>
                    </details>
                </div>
                `}
                
                <div class="actions">
                    ${!state.waitingForNext ? `
                    <button class="btn btn-primary" id="submit-btn">Check Answer</button>
                    ${state.mode === 'practice' || state.mode === 'career' || state.mode === 'quiz' ? `
                    <button class="btn btn-secondary" id="skip-btn">Skip</button>
                    <button class="btn btn-ghost-warn" id="hint-btn" onclick="showHint()" ${hintsShown >= totalHints || state.solutionRevealed ? 'disabled' : ''}>${hintsShown === 0 ? 'Hint' : `Next Hint (${hintsShown}/${totalHints})`}</button>
                    <button class="btn btn-ghost-danger" id="solution-btn" onclick="showSolution()">Show Solution</button>
                    ` : state.mode === 'ruleIdentification' ? `
                    <button class="btn btn-secondary" id="skip-btn">Skip</button>
                    <button class="btn btn-ghost-danger" id="solution-btn" onclick="showRuleAnswer()">Show Answer</button>
                    ` : `
                    <button class="btn btn-secondary" id="skip-btn">Skip</button>
                    ${state.mode === 'timeAttack' ? `<button class="btn btn-ghost-danger" id="end-ta-btn" onclick="endTimedMode()">End Timed Mode</button>` : ''}
                    `}
                    ` : `
                    <button class="btn btn-primary btn-next" id="next-btn">
                        Next Problem &rarr; <span class="key-hint">[Enter]</span>
                    </button>
                    `}
                </div>
                
                <div id="feedback-msg" class="feedback ${state.feedbackClass}" aria-live="polite" role="status">${state.feedbackText}</div>

                ${!state.solutionRevealed && hintsShown > 0 && state.problem ? `
                <div id="steps-container" class="steps-container">
                    <h3 class="steps-heading">Hint (${hintsShown} of ${totalHints}):</h3>
                    <ul class="steps-list">
                        ${state.problem.hints.slice(0, hintsShown).map((h, idx) => `
                            <li class="step-item${idx >= state.prevStepsRevealed ? ' fade-in' : ''}">${renderInlineMath(h)}</li>
                        `).join('')}
                    </ul>
                </div>
                ` : (state.solutionRevealed || (state.waitingForNext && state.mode !== 'ruleIdentification')) && state.problem && state.problem.steps.length > 0 ? `
                <div id="steps-container" class="steps-container">
                    <h3 class="steps-heading">Solution:</h3>
                    <ul class="steps-list">
                        ${state.problem.steps.slice(0, Math.min(2, state.problem.steps.length)).map((step) => `
                            <li class="step-item">${renderInlineMath(step)}</li>
                        `).join('')}
                    </ul>
                    ${state.problem.steps.length > 2 ? `
                    <details class="solution-details">
                        <summary>Show more (${state.problem.steps.length - 2} algebra &amp; final steps)</summary>
                        <ul class="steps-list">
                            ${state.problem.steps.slice(2).map((step) => `
                                <li class="step-item">${renderInlineMath(step)}</li>
                            `).join('')}
                        </ul>
                    </details>
                    ` : ''}
                    ${state.problem.simplifiedTex ? `<p class="step-item"><strong>Simplified:</strong> ${katex.renderToString(state.problem.simplifiedTex, { throwOnError: false })}</p>` : ''}
                </div>
                ` : ''}
            </div>
        </div>
        `}
        </section>
        </main>
    `;

    // Render Math
    if (state.problem && !state.gameOver && !(state.mode === 'timeAttack' && state.timeAttackReady)) {
        const display = document.getElementById('math-display');
        if (display) {
            katex.render(state.problem.formulaTex || state.problem.tex, display, {
                throwOnError: false,
                displayMode: true
            });
        }

        // Render Quiz Mode Options
        if (state.mode === 'quiz' && state.problem.quizData) {
            state.problem.quizData.options.forEach(opt => {
                if (!opt.isNone) {
                    const optEl = document.getElementById(`quiz-opt-content-${opt.id}`);
                    if (optEl) {
                        try {
                            katex.render(opt.text, optEl, {
                                throwOnError: false,
                                displayMode: true
                            });
                        } catch(e) {
                            optEl.textContent = opt.text;
                        }
                    }
                }
            });

            const mathRevealEl = document.getElementById('quiz-correct-math-reveal');
            if (mathRevealEl) {
                try {
                    katex.render(state.problem.quizData.correctTex, mathRevealEl, {
                        throwOnError: false
                    });
                } catch(e) {
                    mathRevealEl.textContent = state.problem.quizData.correctTex;
                }
            }
        }
    }

    // Event Listeners
    if (!state.gameOver && !(state.mode === 'timeAttack' && state.timeAttackReady)) {
        const subBtn = document.getElementById('submit-btn');
        if (subBtn) subBtn.addEventListener('click', handleSubmit);
        
        const skipBtn = document.getElementById('skip-btn');
        if (skipBtn) skipBtn.addEventListener('click', skipProblem);
        
        const ansInput = document.getElementById('answer-input');
        if (ansInput) {
            ansInput.addEventListener('input', (e) => {
                state.currentInput = e.target.value;
                if (state.feedbackClass === 'incorrect') {
                    ansInput.classList.remove('input-error');
                }
                updateLivePreview();
            });
            ansInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!state.waitingForNext) {
                        handleSubmit();
                    } else if (Date.now() - (state.lastSubmitTime || 0) > 250) {
                        nextProblem();
                    }
                }
            });
            updateLivePreview();
            
            const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
            const reqFocus = state.focusTarget;
            state.focusTarget = null;
            if (reqFocus) {
                const tEl = document.getElementById(reqFocus);
                if (tEl && !tEl.disabled) tEl.focus();
                else if (!isTouch) ansInput.focus();
            } else if (!state.waitingForNext && !isTouch && (state.focusPending || state.feedbackClass === 'incorrect')) {
                ansInput.focus();
                if (state.feedbackClass === 'incorrect') {
                    ansInput.select();
                }
            }
            state.focusPending = false;
        }
        
        const nxtBtn = document.getElementById('next-btn');
        if (nxtBtn) {
            nxtBtn.addEventListener('click', nextProblem);
            if (state.waitingForNext) {
                setTimeout(() => {
                    const b = document.getElementById('next-btn');
                    if (b) b.focus();
                }, 0);
            }
        }
    }
    state.prevStepsRevealed = state.stepsRevealed;
}

// Actions
window.showHint = function() {
    if (!state.problem || state.solutionRevealed) return;
    const totalHints = (state.problem.hints || []).length;
    if (state.stepsRevealed < totalHints) {
        state.stepsRevealed++;
        state.focusTarget = 'hint-btn';
        render();
        const plain = (state.problem.hints[state.stepsRevealed - 1] || '').replace(/\$[^$]+\$/g, 'expression');
        announceStatus(`Hint ${state.stepsRevealed} of ${totalHints}: ${plain}`);
    }
};

window.showRuleAnswer = function() {
    if (!state.problem || state.mode !== 'ruleIdentification') return;
    state.solutionRevealed = true;
    state.streak = 0;
    state.waitingForNext = true;
    state.feedbackText = buildRuleIdReveal(state.problem);
    state.feedbackClass = 'incorrect';
    render();
    announceStatus(`The rule is ${RULE_LABELS[state.problem.rule] || state.problem.rule}.`);
};

window.showSolution = function() {
    if (!state.problem) return;
    state.stepsRevealed = state.problem.steps.length;
    state.solutionRevealed = true;
    state.streak = 0;
    render();
    announceStatus('Solution revealed.');
};

window.toggleRule = function(rule) {
    if (state.mode === 'career') {
        if (state.level < (RULE_REQS[rule] || 1)) return;
    }
    state.ruleError = '';
    state.rules[rule] = !state.rules[rule];
    if (!Object.values(state.rules).some(v => v)) {
        state.rules[rule] = true;
        state.ruleError = 'At least one rule must stay selected.';
        render();
        return;
    }
    state.modeRules[state.mode] = { ...state.rules };
    saveSettings();
    const hasDraft = !state.waitingForNext && !state.gameOver && state.currentInput && state.currentInput.trim().length > 0 && state.mode !== 'quiz' && state.mode !== 'ruleIdentification';
    if (hasDraft) {
        state.pendingSettingsNote = 'Rule selection updated — it will apply to the next problem so your current answer is not lost.';
        render();
        return;
    }
    if (state.problem && !state.rules[state.problem.rule] && (state.mode !== 'timeAttack' || !state.timeAttackReady)) {
        nextProblem();
    } else {
        render();
    }
};

window.selectRule = function(rule) {
    if (state.gameOver || state.waitingForNext) return;
    state.selectedRule = rule;
    render();
};

window.selectQuizOption = function(optId) {
    if (state.gameOver || state.waitingForNext) return;
    state.selectedQuizOption = optId;
    render();
};

window.setDifficulty = function(diff) {
    state.diffError = '';
    state.difficulty = diff;
    saveSettings();
    state.pendingSettingsNote = `Difficulty set to ${diff.charAt(0).toUpperCase() + diff.slice(1)} — it will apply on the next problem.`;
    render();
};

window.toggleDifficulty = function(diff) {
    if (!VALID_DIFFS.includes(diff)) return;
    const active = VALID_DIFFS.filter(d => state.difficulties[d]);
    if (state.difficulties[diff] && active.length <= 1) {
        state.diffError = 'At least one difficulty must remain selected.';
        render();
        return;
    }
    state.diffError = '';
    state.difficulties[diff] = !state.difficulties[diff];
    saveSettings();
    if (state.mode === 'timeAttack' && state.timeAttackReady) {
        render();
        return;
    }
    state.pendingSettingsNote = 'Difficulty selection updated — it will apply on the next problem.';
    render();
};

window.setMode = function(mode) {
    if (mode === 'survival') return;
    state.modeRules[state.mode] = { ...state.rules };
    state.mode = mode;
    state.rules = { ...(state.modeRules[mode] || state.rules) };
    if (mode === 'career') {
        for (let r in RULE_REQS) {
            if (state.level < RULE_REQS[r]) state.rules[r] = false;
        }
        if (!Object.values(state.rules).some(v => v)) state.rules.basic = true;
        const diffReqs = { easy: 1, medium: 3, hard: 5, 'very hard': 8 };
        for (const d of VALID_DIFFS) {
            if (state.level < (diffReqs[d] || 1)) state.difficulties[d] = false;
        }
        if (!VALID_DIFFS.some(d => state.difficulties[d])) state.difficulties.easy = true;
    }
    if (!Object.values(state.rules).some(v => v)) state.rules.basic = true;
    state.modeRules[mode] = { ...state.rules };
    state.timerError = '';
    state.diffError = '';
    state.ruleError = '';
    state.pendingSettingsNote = '';
    saveSettings();
    stopTimer();
    restartGame();
};

function timeAttackTick() {
    if (!state.timerActive || state.mode !== 'timeAttack') return;
    state.timeLeft = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
    
    const timeEl = document.getElementById('timer-display');
    if (timeEl) {
        const m = Math.floor(state.timeLeft / 60);
        const s = state.timeLeft % 60;
        timeEl.textContent = `${m}:${s.toString().padStart(2, '0')}`;
        if (state.timeLeft <= 10) timeEl.style.color = '#ef4444';
    }
    
    if (state.timeLeft <= 0) {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
        state.timerActive = false;
        state.deadline = 0;
        state.gameOver = true;
        state.timeUp = true;
        render();
        announceStatus(`Time's up. Final score ${state.score}.`);
    } else if (state.timeLeft <= 10 && !state.warnedLowTime) {
        state.warnedLowTime = true;
        announceStatus('10 seconds remaining.');
    }
}

window.skipProblem = function() {
    if (state.mode === 'timeAttack' && state.timerActive && state.problem && !state.gameOver) {
        state.missedProblems.push({
            tex: state.problem.tex,
            userAnswer: '(skipped)',
            correctTex: state.problem.correctTex,
            steps: state.problem.steps || []
        });
        state.streak = 0;
    }
    nextProblem();
};

window.startTimeAttack = function() {
    state.score = 0;
    state.streak = 0;
    state.roundMaxStreak = 0;
    state.missedProblems = [];
    state.gameOver = false;
    state.timeUp = false;
    state.timeAttackReady = false;
    state.warnedLowTime = false;
    if (timerIntervalId) clearInterval(timerIntervalId);
    state.timeLeft = TA_START_SECONDS;
    state.deadline = Date.now() + TA_START_SECONDS * 1000;
    state.timerActive = true;
    timerIntervalId = setInterval(timeAttackTick, 500);
    nextProblem();
};

window.endTimedMode = function() {
    if (state.mode !== 'timeAttack') return;
    if (timerIntervalId) clearInterval(timerIntervalId);
    timerIntervalId = null;
    state.timerActive = false;
    state.deadline = 0;
    saveStats();
    state.gameOver = true;
    state.timeUp = false;
    render();
    announceStatus(`Timed Mode ended. Final score ${state.score}.`);
};

window.restartGame = function() {
    state.score = 0;
    state.streak = 0;
    state.roundMaxStreak = 0;
    state.missedProblems = [];
    state.gameOver = false;
    state.timeUp = false;
    state.warnedLowTime = false;
    if (timerIntervalId) clearInterval(timerIntervalId);
    timerIntervalId = null;
    state.timerActive = false;
    state.deadline = 0;

    if (state.mode === 'timeAttack') {
        state.timeAttackReady = true;
        state.timeLeft = TA_START_SECONDS;
        state.feedbackText = '';
        state.feedbackClass = '';
        render();
        return;
    }
    state.timeAttackReady = false;
    nextProblem();
};

window.startTimer = function() {
    const inputEl = document.getElementById('timer-input');
    const rawVal = inputEl ? inputEl.value.trim() : '';
    const mins = parseInt(rawVal, 10);
    if (!rawVal || isNaN(mins) || mins < 1 || mins > 60) {
        state.timerError = 'Enter a whole number between 1 and 60 minutes.';
        const errEl = document.getElementById('timer-error');
        if (errEl) errEl.textContent = state.timerError;
        return;
    }
    state.timerError = '';
    const secs = mins * 60;
    
    state.timeLeft = secs;
    state.deadline = Date.now() + secs * 1000;
    state.practiceTimeLimit = secs;
    state.practiceTimeLimitMins = mins;
    state.timerActive = true;
    state.gameOver = false;
    state.timeUp = false;
    state.score = 0;
    state.streak = 0;
    
    if (timerIntervalId) clearInterval(timerIntervalId);
    timerIntervalId = setInterval(() => {
        if (!state.timerActive) return;
        if (state.waitingForNext && state.mode === 'practice') {
            state.deadline = Date.now() + state.timeLeft * 1000;
            return;
        }
        state.timeLeft = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
        
        const timeEl = document.getElementById('timer-display');
        if (timeEl) {
            const m = Math.floor(state.timeLeft / 60);
            const s = state.timeLeft % 60;
            timeEl.textContent = `${m}:${s.toString().padStart(2, '0')}`;
        }
        
        if (state.timeLeft <= 0) {
            if (state.mode === 'practice') {
                state.timeUp = true;
                state.waitingForNext = true;
                state.feedbackText = "Time's up! Here is the solution.";
                state.feedbackClass = 'incorrect';
                showSolution();
            } else {
                clearInterval(timerIntervalId);
                timerIntervalId = null;
                state.timerActive = false;
                state.deadline = 0;
                state.gameOver = true;
                state.timeUp = true;
                render();
            }
        }
    }, 500);
    
    nextProblem();
};

window.stopTimer = function() {
    if (timerIntervalId) clearInterval(timerIntervalId);
    timerIntervalId = null;
    state.timerActive = false;
    state.deadline = 0;
    state.timeUp = false;
    render();
};

function getDerivativeShape(prob) {
    if (!prob) return '';
    const e = (prob.expr || '').replace(/\d+/g, '#').replace(/[xtu]/g, 'v');
    return `${prob.rule}:${e}`;
}

function nextProblem() {
    let newProb = generateProblem();
    let maxRetries = 12;
    while (newProb && maxRetries > 0 && (
        state.recentExprs.includes(newProb.expr) ||
        (maxRetries > 3 && state.recentShapes.includes(getDerivativeShape(newProb)))
    )) {
        newProb = generateProblem();
        maxRetries--;
    }
    if (newProb) {
        state.recentExprs.push(newProb.expr);
        if (state.recentExprs.length > 10) state.recentExprs.shift();
        const sh = getDerivativeShape(newProb);
        if (sh) {
            state.recentShapes.push(sh);
            if (state.recentShapes.length > 4) state.recentShapes.shift();
        }
    }
    state.problem = newProb;
    state.isNewProblem = true;
    state.feedbackText = '';
    state.feedbackClass = '';
    state.waitingForNext = false;
    state.stepsRevealed = 0;
    state.prevStepsRevealed = 0;
    state.solutionRevealed = false;
    state.scoredCurrentProblem = false;
    state.attemptsOnCurrent = 0;
    state.pendingSettingsNote = '';
    state.selectedRule = null;
    state.selectedQuizOption = null;
    state.currentInput = '';
    state.focusPending = true;
    const oldInput = document.getElementById('answer-input');
    if (oldInput) oldInput.value = '';
    if (state.mode === 'practice' && state.timerActive && state.practiceTimeLimit > 0) {
        state.timeLeft = state.practiceTimeLimit;
        state.deadline = Date.now() + state.practiceTimeLimit * 1000;
        state.timeUp = false;
    }
    render();
}

function handleSubmit() {
    if (!state.problem || state.waitingForNext || state.scoredCurrentProblem) return;
    state.lastSubmitTime = Date.now();
    let isCorrect = false;
    let processedInput = "";
    let rawInput = "";
    
    if (state.mode === 'ruleIdentification') {
        if (!state.selectedRule) return;
        rawInput = RULE_LABELS[state.selectedRule] || state.selectedRule;
        state.currentInput = rawInput;
        isCorrect = (state.problem.rules || [state.problem.rule]).includes(state.selectedRule);
    } else if (state.mode === 'quiz') {
        if (!state.selectedQuizOption) {
            state.feedbackText = 'Please select an option (A, B, C, D, or E) first.';
            state.feedbackClass = 'incorrect';
            render();
            return;
        }
        const quizData = state.problem.quizData;
        const chosenOpt = quizData.options.find(o => o.id === state.selectedQuizOption);
        isCorrect = (state.selectedQuizOption === quizData.correctOptionId);
        rawInput = `Option (${chosenOpt.id})${chosenOpt.isNone ? ': None of the above' : ''}`;
        state.currentInput = rawInput;
    } else {
        const inputEl = document.getElementById('answer-input');
        if (!inputEl) return;
        rawInput = inputEl.value;
        if (!rawInput.trim()) return;
        
        state.currentInput = rawInput;
        
        const checkResult = checkEquivalence(rawInput, state.problem.correctExpr, state.problem.varName);
        if (checkResult.error === 'parse_error') {
            state.feedbackText = `✗ <span class="wrong-answer-echo">"${escapeHtml(rawInput)}"</span> could not be parsed. Check your syntax and try again.`;
            state.feedbackClass = 'incorrect';
            render();
            announceStatus('Could not parse your expression. Check syntax and try again.');
            return;
        }
        if (checkResult.error === 'has_constant_c') {
            state.attemptsOnCurrent += 1;
            state.feedbackText = `✗ ${escapeHtml(checkResult.message)}`;
            state.feedbackClass = 'incorrect';
            render();
            announceStatus(checkResult.message);
            return;
        }
        isCorrect = checkResult.isCorrect;
    }
    
    if (isCorrect) {
        state.scoredCurrentProblem = true;
        const probDiff = (state.problem && state.problem.difficulty) || state.difficulty;
        let points = 0;
        let levelUpMsg = '';
        let timeBonusMsg = '';
        let comboMsg = '';

        if (!state.solutionRevealed) {
            points = 10 + (state.streak * 5);
            if (state.mode === 'timeAttack') points *= 2;
            state.score += points;
            state.streak += 1;
            state.totalSolved += 1;
            if (state.attemptsOnCurrent === 0 && state.stepsRevealed === 0) {
                state.firstAttemptCorrect += 1;
            }
            if (state.streak > state.roundMaxStreak) state.roundMaxStreak = state.streak;

            if (state.mode === 'career') {
                let xpGained = 10;
                if (probDiff === 'medium') xpGained = 20;
                if (probDiff === 'hard') xpGained = 30;
                if (probDiff === 'very hard') xpGained = 50;
                state.xp += xpGained;
                while (state.xp >= getXpForLevel(state.level)) {
                    state.xp -= getXpForLevel(state.level);
                    state.level += 1;
                    levelUpMsg = ' • 🎊 LEVEL UP!';
                    document.body.classList.add('flash-gold');
                    setTimeout(() => document.body.classList.remove('flash-gold'), 600);
                }
            }

            if (state.mode === 'timeAttack') {
                const bonus = TIME_ATTACK_BONUS[probDiff] || 45;
                state.deadline += bonus * 1000;
                state.timeLeft = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
                timeBonusMsg = ` • ⏱️ +${bonus}s`;
            }

            saveStats();
            if (state.streak >= 3) comboMsg = ' • 🔥 COMBO!';
        }
        
        const usedHints = state.stepsRevealed > 0;
        state.waitingForNext = true;
        state.stepsRevealed = state.problem.steps.length;
        
        let quizCorrectDetail = '';
        if (state.mode === 'quiz') {
            const quizData = state.problem.quizData;
            if (quizData.isNoneCorrect) {
                quizCorrectDetail = `<div class="quiz-none-reveal">Option (${quizData.correctOptionId}) is correct! None of the choices matched the true derivative: <span id="quiz-correct-math-reveal"></span></div>`;
            } else {
                quizCorrectDetail = `<div class="quiz-none-reveal">Option (${quizData.correctOptionId}) is correct!</div>`;
            }
        }
        
        const completionTag = state.solutionRevealed
            ? '(After viewing solution — no points or XP)'
            : (usedHints ? '(With hints)' : (state.attemptsOnCurrent > 0 ? '(After retry)' : '(First attempt)'));

        state.feedbackText = `
            <div class="feedback-correct-card">
                <div class="feedback-correct-badge">
                    <span class="feedback-icon">✓</span>
                    <span class="feedback-title">CORRECT!</span>
                </div>
                <div class="feedback-details">
                    ${points > 0 ? `<span class="feedback-points">+${points} points</span>` : ''}
                    <span class="feedback-points">${completionTag}</span>
                    ${timeBonusMsg ? `<span class="feedback-time-bonus">${timeBonusMsg}</span>` : ''}
                    ${comboMsg ? `<span class="feedback-combo">${comboMsg}</span>` : ''}
                    ${levelUpMsg ? `<span class="feedback-levelup">${levelUpMsg}</span>` : ''}
                </div>
                ${quizCorrectDetail}
            </div>
        `;
        state.feedbackClass = 'correct';
        render();
        announceStatus(`Correct. Score ${state.score}, streak ${state.streak}.`);
        const nb = document.getElementById('next-btn');
        if (nb) nb.focus();
    } else {
        state.streak = 0;
        state.attemptsOnCurrent += 1;
        
        if (state.mode === 'timeAttack') {
            if (!state.missedProblems.some(mp => mp.tex === state.problem.tex && mp.userAnswer === rawInput)) {
                state.missedProblems.push({
                    tex: state.problem.tex,
                    userAnswer: rawInput,
                    correctTex: state.problem.correctTex,
                    steps: state.problem.steps || []
                });
            }
            state.deadline = Math.max(Date.now(), state.deadline - 5000);
            state.timeLeft = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
            saveStats();
            document.body.classList.add('flash-red');
            setTimeout(() => document.body.classList.remove('flash-red'), 300);
            
            if (state.timeLeft === 0) {
                clearInterval(timerIntervalId);
                timerIntervalId = null;
                state.timerActive = false;
                state.deadline = 0;
                state.gameOver = true;
                state.timeUp = true;
                render();
                announceStatus(`Time's up. Final score ${state.score}.`);
                return;
            }
        }
        
        if (state.mode === 'ruleIdentification') {
            if (state.attemptsOnCurrent >= 2) {
                state.feedbackText = buildRuleIdReveal(state.problem);
                state.feedbackClass = 'incorrect';
                state.waitingForNext = true;
                render();
                announceStatus(`The rule is ${RULE_LABELS[state.problem.rule] || state.problem.rule}.`);
            } else {
                const nudge = buildRuleIdNudge(state.selectedRule, state.problem);
                state.feedbackText = `✗ <span class="wrong-answer-echo">"${escapeHtml(rawInput)}"</span> is not the best choice.<div class="rule-explain-detail">${renderInlineMath(nudge)}</div>`;
                state.feedbackClass = 'incorrect';
                render();
                announceStatus(`Not quite. ${nudge.replace(/\$[^$]+\$/g, '')}`);
            }
            return;
        }
        
        state.feedbackText = `✗ <span class="wrong-answer-echo">"${escapeHtml(rawInput)}"</span> is incorrect. Try again!`;
        state.feedbackClass = 'incorrect';
        render();
        announceStatus('Incorrect. Try again.');
    }
}

// Dev-only sample view: open index.html?sample to preview generated problems per rule/difficulty
function renderSamplePage() {
    const params = new URLSearchParams(window.location.search);
    const perCell = Math.max(1, Math.min(30, parseInt(params.get('n') || '8', 10) || 8));
    const onlyRule = params.get('rule');
    const rules = Object.keys(RULE_LABELS).filter(r => !onlyRule || r === onlyRule);
    const diffs = ['easy', 'medium', 'hard', 'very hard'];

    let html = `
        <div style="max-width: 1400px; margin: 0 auto; padding: 1.5rem; color: #e2e8f0;">
            <h1 style="margin-bottom: 0.25rem;">Problem Sampler</h1>
            <p style="color: #94a3b8; margin-top: 0;">
                ${perCell} problems per rule &amp; difficulty, generated live from the current code. Refresh for a new batch.
                Filters: <code>?sample&amp;rule=chain</code>, <code>?sample&amp;n=15</code>.
                <a href="${window.location.pathname}" style="color: #60a5fa;">Back to app</a>
            </p>
            <label style="display: inline-flex; gap: 0.4rem; align-items: center; margin-bottom: 1rem; cursor: pointer;">
                <input type="checkbox" id="sample-show-answers"> Show answers
            </label>`;

    for (const rule of rules) {
        html += `<h2 style="border-bottom: 1px solid #334155; padding-bottom: 0.3rem; margin-top: 2rem;">${RULE_LABELS[rule]}</h2>
            <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem;">`;
        for (const diff of diffs) {
            html += `<div style="background: rgba(30, 41, 59, 0.7); border: 1px solid #334155; border-radius: 8px; padding: 0.75rem; overflow-x: auto;">
                <h3 style="margin: 0 0 0.5rem; text-transform: capitalize; color: #93c5fd;">${diff}</h3>`;
            for (let i = 0; i < perCell; i++) {
                let probTex = '', ansTex = '', err = '';
                try {
                    const gen = generators[rule].generate('x', diff);
                    probTex = gen.tex;
                    ansTex = getCorrectTex(gen.steps, gen.expr, 'x');
                } catch (e) {
                    err = escapeHtml(e && e.message ? e.message : String(e));
                }
                html += `<div style="padding: 0.4rem 0; border-top: 1px dashed #334155;">
                    ${err
                        ? `<span style="color: #f87171;">Generator error: ${err}</span>`
                        : `<div class="sample-tex" data-tex="${escapeHtml(probTex)}"></div>
                           <div class="sample-ans" data-tex="${escapeHtml(ansTex)}" style="display: none; color: #86efac; font-size: 0.85em; margin-top: 0.2rem;"></div>`}
                </div>`;
            }
            html += `</div>`;
        }
        html += `</div>`;
    }
    html += `</div>`;

    const app = document.getElementById('app');
    app.innerHTML = html;
    app.querySelectorAll('.sample-tex, .sample-ans').forEach(el => {
        try {
            katex.render(el.dataset.tex, el, { throwOnError: false, displayMode: false });
        } catch (e) {
            el.textContent = el.dataset.tex;
        }
    });
    const toggle = document.getElementById('sample-show-answers');
    toggle.addEventListener('change', () => {
        app.querySelectorAll('.sample-ans').forEach(el => { el.style.display = toggle.checked ? 'block' : 'none'; });
    });
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    if (new URLSearchParams(window.location.search).has('sample')) {
        renderSamplePage();
        return;
    }
    document.addEventListener('keydown', (e) => {
        // Prevent hotkeys from firing if typing in a non-answer input field
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') && e.target.id !== 'answer-input') {
            return;
        }
        if (e.key === 'Enter') {
            if (state.waitingForNext && !state.gameOver) {
                if (e.repeat || (Date.now() - (state.lastSubmitTime || 0) < 250)) {
                    e.preventDefault();
                    return;
                }
                e.preventDefault();
                nextProblem();
                return;
            }
            if (state.mode === 'ruleIdentification' && state.selectedRule && !state.waitingForNext && !state.gameOver) {
                e.preventDefault();
                handleSubmit();
                return;
            }
            if (state.mode === 'quiz' && state.selectedQuizOption && !state.waitingForNext && !state.gameOver) {
                e.preventDefault();
                handleSubmit();
                return;
            }
        }
        if (state.mode === 'ruleIdentification' && !state.gameOver && !state.waitingForNext) {
            if (e.key === '1') { window.selectRule('basic'); return; }
            if (e.key === '2') { window.selectRule('product'); return; }
            if (e.key === '3') { window.selectRule('quotient'); return; }
            if (e.key === '4') { window.selectRule('chain'); return; }
            if (e.key === '5') { window.selectRule('combined'); return; }
        }
        if (state.mode === 'quiz' && !state.gameOver && !state.waitingForNext) {
            const k = e.key.toUpperCase();
            if (k === 'A' || k === '1') { window.selectQuizOption('A'); return; }
            if (k === 'B' || k === '2') { window.selectQuizOption('B'); return; }
            if (k === 'C' || k === '3') { window.selectQuizOption('C'); return; }
            if (k === 'D' || k === '4') { window.selectQuizOption('D'); return; }
            if (k === 'E' || k === '5') { window.selectQuizOption('E'); return; }
        }
    });
    loadSettings();
    restartGame();
});
