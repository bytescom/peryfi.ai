import { Theme } from '@/constants/theme';
import type { EnrichedTransaction } from '@/db/queries/transactions';
import { localDateISO, localDayFromTimestamp } from '@/utils/dates';
import { formatCurrency } from '@/utils/formatters';
import type { MonthlyCycleBounds } from '@/utils/monthlyCycle';
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

export interface RadialBalanceChartProps {
  balance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  cycleBounds: MonthlyCycleBounds;
  transactions: EnrichedTransaction[];
}

interface DailySpike {
  dateISO: string;
  dayNumber: number;
  amount: number;
  visualRatio: number;
  color: string;
  isToday: boolean;
  isFuture: boolean;
}

/**
 * Normalized radial dial geometry relative to the square SVG `size`.
 * Active spending spokes originate at `innerStart` and terminate at `<= maxTipR`,
 * keeping even rounded stroke caps cleanly inside `ring2`.
 */
const DIAL = {
  innerStart: 0.254,
  baseEnd: 0.284,
  ring1: 0.354,
  ring2: 0.432,
  maxTipR: 0.415,
  stroke: 0.0135,
  labelR: 0.472,
  todayDotR: 0.232,
} as const;

const MAX_CYCLE_DAYS = 32;

/**
 * Bucket monthly cycle expenses strictly by calendar day (`startDate` inclusive
 * to `endDate` exclusive), scaling spike lengths proportionally against the
 * peak spending day in the active cycle.
 */
export function buildMonthlyDailySpikes(
  cycleBounds: MonthlyCycleBounds,
  transactions: EnrichedTransaction[],
  referenceDate: Date = new Date()
): DailySpike[] {
  const todayISO = localDateISO(referenceDate).slice(0, 10);

  const daySlots: { dateISO: string; dayNumber: number }[] = [];
  const start = cycleBounds.startDate;
  const endMs = cycleBounds.endDate.getTime();
  for (let offset = 0; offset < MAX_CYCLE_DAYS; offset++) {
    const cursor = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset,
      0,
      0,
      0,
      0
    );
    if (cursor.getTime() >= endMs) break;
    daySlots.push({
      dateISO: localDateISO(cursor).slice(0, 10),
      dayNumber: cursor.getDate(),
    });
  }

  if (daySlots.length === 0) return [];

  const totalsByDay = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    const txDay = localDayFromTimestamp(tx.date);
    if (!txDay) continue;
    totalsByDay.set(txDay, (totalsByDay.get(txDay) ?? 0) + Math.abs(tx.amount || 0));
  }

  let maxDaySpend = 0;
  for (const slot of daySlots) {
    const spent = totalsByDay.get(slot.dateISO) ?? 0;
    if (spent > maxDaySpend) maxDaySpend = spent;
  }

  return daySlots.map((slot) => {
    const amount = totalsByDay.get(slot.dateISO) ?? 0;
    const isToday = slot.dateISO === todayISO;
    const isFuture = slot.dateISO > todayISO;

    if (amount <= 0 || maxDaySpend <= 0) {
      return {
        ...slot,
        amount: 0,
        visualRatio: 0,
        color: Theme.colors.sageTintBorder,
        isToday,
        isFuture,
      };
    }

    const linearRatio = Math.min(1, amount / maxDaySpend);
    // Keep low-spend days readable while ensuring the peak day hits 1.0 (= maxTipR).
    const visualRatio = 0.22 + 0.78 * Math.sqrt(linearRatio);

    let color = Theme.colors.growth;
    if (linearRatio >= 0.72) color = Theme.colors.accentDeep;
    else if (linearRatio >= 0.35) color = Theme.colors.primary;

    return {
      ...slot,
      amount,
      visualRatio,
      color,
      isToday,
      isFuture,
    };
  });
}

function getCardinalIndices(totalDays: number): Set<number> {
  if (totalDays <= 0) return new Set();
  return new Set([
    0,
    Math.floor(totalDays / 4),
    Math.floor(totalDays / 2),
    Math.floor((totalDays * 3) / 4),
  ]);
}

export const RadialBalanceChart = React.memo(function RadialBalanceChart({
  balance,
  monthlyIncome,
  monthlyExpense,
  cycleBounds,
  transactions,
}: RadialBalanceChartProps) {
  const [size, setSize] = useState(310);

  const onContainerLayout = useCallback(
    (event: { nativeEvent: { layout: { width: number } } }) => {
      const next = Math.round(Math.min(event.nativeEvent.layout.width, 360));
      if (next > 0) {
        setSize((prev) => (Math.abs(prev - next) > 1 ? next : prev));
      }
    },
    []
  );

  const spikes = useMemo(
    () => buildMonthlyDailySpikes(cycleBounds, transactions),
    [cycleBounds, transactions]
  );

  const monthlyStatus = useMemo(() => {
    if (monthlyIncome > 0) {
      const rate = ((monthlyIncome - monthlyExpense) / monthlyIncome) * 100;
      if (rate >= 0) {
        return {
          text: `▲ ${rate.toFixed(1)}% saved`,
          bg: Theme.colors.successTint,
          fg: Theme.colors.income,
        };
      }
      return {
        text: `▼ ${Math.abs(rate).toFixed(1)}% over`,
        bg: Theme.colors.dangerWash,
        fg: Theme.colors.expense,
      };
    }
    if (monthlyExpense > 0) {
      return {
        text: '▼ Outflow only',
        bg: Theme.colors.dangerWash,
        fg: Theme.colors.expense,
      };
    }
    return {
      text: '0.0% this month',
      bg: Theme.colors.sageFog,
      fg: Theme.colors.textSubtle,
    };
  }, [monthlyIncome, monthlyExpense]);

  const {
    gradients,
    baseLines,
    extensionLines,
    dayLabels,
    todayMarker,
    ring1,
    ring2,
  } = useMemo(() => {
    const c = size / 2;
    const innerStart = DIAL.innerStart * size;
    const baseEnd = DIAL.baseEnd * size;
    const maxExt = (DIAL.maxTipR - DIAL.baseEnd) * size;
    const strokeW = DIAL.stroke * size;
    const labelR = DIAL.labelR * size;
    const todayDotR = DIAL.todayDotR * size;
    const totalDays = Math.max(1, spikes.length);
    const cardinals = getCardinalIndices(spikes.length);
    const labelFontSize = Math.max(9.5, Math.round(size * 0.031));

    const grads: React.ReactElement[] = [];
    const bases: React.ReactElement[] = [];
    const extensions: React.ReactElement[] = [];
    const labels: React.ReactElement[] = [];
    let todayDot: React.ReactElement | null = null;

    spikes.forEach((spike, i) => {
      const rad = ((i * 360) / totalDays - 90) * (Math.PI / 180);
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const x1 = c + innerStart * cos;
      const y1 = c + innerStart * sin;
      const baseX = c + baseEnd * cos;
      const baseY = c + baseEnd * sin;

      if (spike.isToday) {
        todayDot = (
          <Circle
            key={`today-dot-${spike.dateISO}`}
            cx={c + todayDotR * cos}
            cy={c + todayDotR * sin}
            r={Math.max(2.2, strokeW * 0.48)}
            fill={Theme.colors.primary}
          />
        );
      }

      if (cardinals.has(i)) {
        labels.push(
          <SvgText
            key={`day-label-${spike.dateISO}`}
            x={c + labelR * cos}
            y={c + labelR * sin}
            fill={spike.isToday ? Theme.colors.primary : Theme.colors.placeholder}
            fontSize={labelFontSize}
            fontFamily={spike.isToday ? Theme.font.bold : Theme.font.semibold}
            textAnchor="middle"
            alignmentBaseline="central"
          >
            {String(spike.dayNumber)}
          </SvgText>
        );
      }

      if (spike.visualRatio <= 0.001) {
        bases.push(
          <Line
            key={`spoke-base-${spike.dateISO}`}
            x1={x1}
            y1={y1}
            x2={baseX}
            y2={baseY}
            stroke={spike.isToday ? Theme.colors.primary : Theme.colors.sageTintBorder}
            strokeOpacity={spike.isFuture ? 0.42 : 0.95}
            strokeWidth={strokeW}
            strokeLinecap="round"
          />
        );
        return;
      }

      const tipR = baseEnd + spike.visualRatio * maxExt;
      const tipX = c + tipR * cos;
      const tipY = c + tipR * sin;
      const gradId = `monthly-spoke-grad-${i}`;

      grads.push(
        <LinearGradient
          key={gradId}
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1={x1}
          y1={y1}
          x2={tipX}
          y2={tipY}
        >
          <Stop offset="0%" stopColor={spike.color} stopOpacity={0.78} />
          <Stop offset="100%" stopColor={spike.color} stopOpacity={1} />
        </LinearGradient>
      );

      extensions.push(
        <Line
          key={`spoke-ext-${spike.dateISO}`}
          x1={x1}
          y1={y1}
          x2={tipX}
          y2={tipY}
          stroke={`url(#${gradId})`}
          strokeWidth={strokeW}
          strokeLinecap="round"
        />
      );
    });

    return {
      gradients: grads,
      baseLines: bases,
      extensionLines: extensions,
      dayLabels: labels,
      todayMarker: todayDot,
      ring1: DIAL.ring1 * size,
      ring2: DIAL.ring2 * size,
    };
  }, [spikes, size]);

  const c = size / 2;
  const centerSafeWidth = Math.round(size * DIAL.innerStart * 1.76);
  const formattedBalance = formatCurrency(balance);
  const charCount = formattedBalance.length;
  const baseScale = Math.min(1, size / 330);
  const rawBalanceSize =
    charCount <= 8
      ? 24
      : charCount <= 10
        ? 21
        : charCount <= 12
          ? 18
          : charCount <= 14
            ? 16
            : 14;
  const balanceFontSize = Math.max(13, Math.round(rawBalanceSize * baseScale));

  return (
    <View style={styles.wrapper} onLayout={onContainerLayout}>
      <View style={[styles.dialContainer, { width: size, height: size }]}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Defs>{gradients}</Defs>
          <Circle
            cx={c}
            cy={c}
            r={ring1}
            stroke={Theme.colors.sageTintBorder}
            strokeWidth={1}
            strokeDasharray="3 4"
            fill="none"
            opacity={0.55}
          />
          <Circle
            cx={c}
            cy={c}
            r={ring2}
            stroke={Theme.colors.sageTintBorder}
            strokeWidth={1}
            strokeDasharray="3 4"
            fill="none"
            opacity={0.55}
          />
          {baseLines}
          {extensionLines}
          {todayMarker}
          {dayLabels}
        </Svg>
        <View style={[styles.centerOverlay, { width: centerSafeWidth }]}>
          <Text style={styles.cycleCaption} numberOfLines={1}>
            {cycleBounds.label}
          </Text>
          <Text style={styles.balanceLabel}>BALANCE</Text>
          <Text
            style={[styles.balanceValue, { fontSize: balanceFontSize }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {formattedBalance}
          </Text>
          <View style={[styles.statusBadge, { backgroundColor: monthlyStatus.bg }]}>
            <Text style={[styles.statusText, { color: monthlyStatus.fg }]} numberOfLines={1}>
              {monthlyStatus.text}
            </Text>
          </View>
        </View>
      </View>

    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 14,
  },
  dialContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cycleCaption: {
    fontFamily: Theme.font.semibold,
    fontSize: 10,
    color: Theme.colors.primary,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  balanceLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 10.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  balanceValue: {
    fontFamily: Theme.font.bold,
    fontSize: 25,
    color: Theme.colors.textDark,
    letterSpacing: -0.5,
    marginBottom: 6,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  statusBadge: {
    borderRadius: Theme.radii.full,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  statusText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
});
