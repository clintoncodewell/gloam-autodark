import {parseColorWithCache, rgbToHexString, type RGBA} from '../../utils/color';

interface RegisteredColor {
    parsed: RGBA;
    background?: {
        value: string;
        variable: string;
    };
    text?: {
        value: string;
        variable: string;
    };
    border?: {
        value: string;
        variable: string;
    };
}

type ColorType = 'background' | 'border' | 'text';

interface ColorPalette {
    background: RGBA[];
    border: RGBA[];
    text: RGBA[];
}

let variablesSheet: CSSStyleSheet | null;

const registeredColors = new Map<string, RegisteredColor>();

// Gloam: every rule we write carries its colour as the fallback, `var(--darkreader-text-000000, #e8e6e3)`,
// so it does not need the variable. Writing one changes a property that the whole page inherits, and Safari
// then works out the style of every element again: once per new colour, on a page that keeps making them.
// So a variable is written only when something reads it without a fallback: the site fix in use
// (useColorVariables), or old rules after the theme changed (declareAllColors).
let declareAll = false;
const usedVariables = new Set<string>();

const types: ColorType[] = ['background', 'text', 'border'];

function declare(only?: Set<string>) {
    const rule = getVariablesRule();
    if (!rule) {
        return;
    }
    registeredColors.forEach((registered) => {
        types.forEach((type) => {
            if (registered[type]) {
                const {variable, value} = registered[type];
                if (!only || only.has(variable)) {
                    rule.style.setProperty(variable, value);
                }
            }
        });
    });
}

/** From now on every colour gets its variable, as in Dark Reader. For rules that hold the colours of the last theme. */
export function declareAllColors(): void {
    declareAll = true;
}

/** Names the variables that the given CSS reads, so they are kept written. */
export function useColorVariables($css: string): void {
    const names = $css.match(/--darkreader-(?:background|text|border)-[0-9a-f]+/g);
    if (!names) {
        return;
    }
    const fresh = new Set<string>();
    names.forEach((name) => {
        if (!usedVariables.has(name)) {
            usedVariables.add(name);
            fresh.add(name);
        }
    });
    if (fresh.size > 0 && !declareAll) {
        declare(fresh);
    }
}

function getVariablesRule() {
    if (!variablesSheet) {
        return null;
    }
    const rules = variablesSheet.cssRules;
    for (let i = 0; i < rules.length; i++) {
        const rule = rules[i] as CSSStyleRule;
        if (rule.selectorText === ':root' && rule.style) {
            return rule;
        }
    }
    return null;
}

export function registerVariablesSheet(sheet: CSSStyleSheet): void {
    variablesSheet = sheet;
    declare(declareAll ? undefined : usedVariables);
}

export function releaseVariablesSheet(): void {
    variablesSheet = null;
    declareAll = false;
    usedVariables.clear();
    clearColorPalette();
}

function getRegisteredVariableValue(type: ColorType, registered: RegisteredColor) {
    return `var(${registered[type]!.variable}, ${registered[type]!.value})`;
}

export function getRegisteredColor(type: ColorType, parsed: RGBA): string | null {
    const hex = rgbToHexString(parsed);
    const registered = registeredColors.get(hex);
    if (registered?.[type]) {
        return getRegisteredVariableValue(type, registered);
    }
    return null;
}

export function registerColor(type: ColorType, parsed: RGBA, value: string): string {
    const hex = rgbToHexString(parsed);

    let registered: RegisteredColor;
    if (registeredColors.has(hex)) {
        registered = registeredColors.get(hex)!;
    } else {
        const parsed = parseColorWithCache(hex)!;
        registered = {parsed};
        registeredColors.set(hex, registered);
    }

    const variable = `--darkreader-${type}-${hex.replace('#', '')}`;
    registered[type] = {variable, value};
    if (declareAll || usedVariables.has(variable)) {
        getVariablesRule()?.style.setProperty(variable, value);
    }

    return getRegisteredVariableValue(type, registered);
}

export function getColorPalette(): ColorPalette {
    const background: RGBA[] = [];
    const border: RGBA[] = [];
    const text: RGBA[] = [];

    registeredColors.forEach((registered) => {
        if (registered.background) {
            background.push(registered.parsed);
        }
        if (registered.border) {
            border.push(registered.parsed);
        }
        if (registered.text) {
            text.push(registered.parsed);
        }
    });

    return {background, border, text};
}

export function clearColorPalette(): void {
    registeredColors.clear();
}
