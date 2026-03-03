export interface ParsedCron {
  minutes: number[];
  hours: number[];
  daysOfMonth: number[];
  months: number[];
  daysOfWeek: number[];
}

export class CronParser {
  parse(expression: string): ParsedCron {
    // Handle special shorthand expressions
    if (expression.startsWith('@')) {
      return this._parseShorthand(expression);
    }

    const parts = expression.trim().split(/\s+/);
    if (parts.length !== 5) {
      throw new Error(`Invalid cron expression: expected 5 fields, got ${parts.length}`);
    }

    return {
      minutes: this._parseField(parts[0], 0, 59),
      hours: this._parseField(parts[1], 0, 23),
      daysOfMonth: this._parseField(parts[2], 1, 31),
      months: this._parseField(parts[3], 1, 12),
      daysOfWeek: this._parseField(parts[4], 0, 6),
    };
  }

  matches(expression: string, date: Date): boolean {
    // Handle @once and @interval at caller level — they don't match via cron fields
    if (expression.startsWith('@once:') || expression.startsWith('@interval:')) {
      return false;
    }

    const parsed = this.parse(expression);
    return (
      parsed.minutes.includes(date.getMinutes()) &&
      parsed.hours.includes(date.getHours()) &&
      parsed.daysOfMonth.includes(date.getDate()) &&
      parsed.months.includes(date.getMonth() + 1) &&
      parsed.daysOfWeek.includes(date.getDay())
    );
  }

  getNextRun(expression: string, after: Date): Date {
    if (expression.startsWith('@once:')) {
      const iso = expression.slice(6);
      const d = new Date(iso);
      if (isNaN(d.getTime())) throw new Error(`Invalid @once date: ${iso}`);
      return d;
    }

    if (expression.startsWith('@interval:')) {
      const ms = this._parseInterval(expression.slice(10));
      return new Date(after.getTime() + ms);
    }

    // Brute-force: walk minute-by-minute up to 366 days
    const limit = 366 * 24 * 60;
    const candidate = new Date(after);
    candidate.setSeconds(0, 0);
    candidate.setMinutes(candidate.getMinutes() + 1);

    for (let i = 0; i < limit; i++) {
      if (this.matches(expression, candidate)) {
        return candidate;
      }
      candidate.setMinutes(candidate.getMinutes() + 1);
    }

    throw new Error(`No next run found within 366 days for: ${expression}`);
  }

  isInterval(expression: string): boolean {
    return expression.startsWith('@interval:');
  }

  isOnce(expression: string): boolean {
    return expression.startsWith('@once:');
  }

  getIntervalMs(expression: string): number {
    if (!expression.startsWith('@interval:')) {
      throw new Error('Not an interval expression');
    }
    return this._parseInterval(expression.slice(10));
  }

  private _parseShorthand(expr: string): ParsedCron {
    switch (expr) {
      case '@yearly':
      case '@annually':
        return this.parse('0 0 1 1 *');
      case '@monthly':
        return this.parse('0 0 1 * *');
      case '@weekly':
        return this.parse('0 0 * * 0');
      case '@daily':
      case '@midnight':
        return this.parse('0 0 * * *');
      case '@hourly':
        return this.parse('0 * * * *');
      default:
        throw new Error(`Unknown cron shorthand: ${expr}`);
    }
  }

  private _parseField(field: string, min: number, max: number): number[] {
    const values = new Set<number>();

    for (const part of field.split(',')) {
      if (part === '*') {
        for (let i = min; i <= max; i++) values.add(i);
      } else if (part.includes('/')) {
        const [range, stepStr] = part.split('/');
        const step = parseInt(stepStr, 10);
        if (isNaN(step) || step <= 0) throw new Error(`Invalid step: ${stepStr}`);

        let start = min;
        let end = max;
        if (range !== '*') {
          if (range.includes('-')) {
            [start, end] = range.split('-').map(Number);
          } else {
            start = parseInt(range, 10);
          }
        }

        for (let i = start; i <= end; i += step) values.add(i);
      } else if (part.includes('-')) {
        const [startStr, endStr] = part.split('-');
        const start = parseInt(startStr, 10);
        const end = parseInt(endStr, 10);
        if (isNaN(start) || isNaN(end)) throw new Error(`Invalid range: ${part}`);
        for (let i = start; i <= end; i++) values.add(i);
      } else {
        const val = parseInt(part, 10);
        if (isNaN(val)) throw new Error(`Invalid value: ${part}`);
        if (val < min || val > max) throw new Error(`Value ${val} out of range [${min}-${max}]`);
        values.add(val);
      }
    }

    return Array.from(values).sort((a, b) => a - b);
  }

  private _parseInterval(str: string): number {
    const match = str.match(/^(\d+)(s|m|h|d)$/);
    if (!match) throw new Error(`Invalid interval: ${str}`);

    const value = parseInt(match[1], 10);
    switch (match[2]) {
      case 's': return value * 1000;
      case 'm': return value * 60 * 1000;
      case 'h': return value * 60 * 60 * 1000;
      case 'd': return value * 24 * 60 * 60 * 1000;
      default: throw new Error(`Unknown interval unit: ${match[2]}`);
    }
  }
}
