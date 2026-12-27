import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  Animated,
  AccessibilityInfo,
  Platform,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import Svg, {
  Path,
  Defs,
  LinearGradient,
  Stop,
  Line,
  Circle,
} from 'react-native-svg';
import { Theme, withAlpha } from '@/constants/theme';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { getCycleBoundsForDate } from '@/utils/monthlyCycle';
import { localDayFromTimestamp } from '@/utils/dates';
import type { EnrichedTransaction } from '@/db/queries/transactions';

export type ChartRange = 'Week' | 'Month';

interface SpendingChartProps {
  initialRange?: ChartRange;
  transactions?: EnrichedTransaction[];
}

interface DataPoint {
  label: string;
  period: string;
  incomePct: number;
  outcomePct: number;
}

function computeWeekData(txs: EnrichedTransaction[]): DataPoint[] {
  const now = new Date();
  const currentDayOfWeek = (now.getDay() + 6) % 7; // Monday = 0, Sunday = 6
  const monday = new Date(now);
  monday.setDate(now.getDate() - currentDayOfWeek);
  monday.setHours(0, 0, 0, 0);

  const days = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((label, index) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + index);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const monthShort = d.toLocaleString('en-US', { month: 'short' });
    return {
      label,
      dateStr: `${yyyy}-${mm}-${dd}`,
      period: `${label}, ${dd} ${monthShort} ${yyyy}`,
    };
  });

  const dayTotals = days.map((day) => {
    let income = 0;
    let outcome = 0;
    for (const tx of txs) {
      // Bucket by the row's LOCAL day: synced rows can store a UTC timestamp
      // whose string prefix lands a day off the device's calendar.
      if (tx.date && localDayFromTimestamp(tx.date) === day.dateStr) {
        if (tx.type === 'income') income += Number(tx.amount) || 0;
        else if (tx.type === 'expense') outcome += Number(tx.amount) || 0;
      }
    }
    return { ...day, income, outcome };
  });

  const maxVal = Math.max(...dayTotals.map((d) => Math.max(d.income, d.outcome)), 0);

  return dayTotals.map((d) => ({
    label: d.label,
    period: d.period,
    incomePct: maxVal > 0 ? Math.round((d.income / maxVal) * 85) : 0,
    outcomePct: maxVal > 0 ? Math.round((d.outcome / maxVal) * 85) : 0,
  }));
}

function computeMonthData(txs: EnrichedTransaction[], cycleStartDay = 1): DataPoint[] {
  const cycle = getCycleBoundsForDate(new Date(), cycleStartDay);
  const totalDays = Math.max(
    1,
    Math.round((cycle.endDate.getTime() - cycle.startDate.getTime()) / (1000 * 60 * 60 * 24))
  );

  // 7 intervals dividing the cycle days
  const step = totalDays / 7;
  const intervalRanges = Array.from({ length: 7 }, (_, i) => {
    const startDayIndex = Math.round(i * step);
    const endDayIndex = i === 6 ? totalDays - 1 : Math.round((i + 1) * step) - 1;

    const dStart = new Date(cycle.startDate);
    dStart.setDate(dStart.getDate() + startDayIndex);

    const dEnd = new Date(cycle.startDate);
    dEnd.setDate(dEnd.getDate() + endDayIndex);
    dEnd.setHours(23, 59, 59, 999);

    const startISO = `${dStart.getFullYear()}-${String(dStart.getMonth() + 1).padStart(2, '0')}-${String(dStart.getDate()).padStart(2, '0')}`;
    const endISO = `${dEnd.getFullYear()}-${String(dEnd.getMonth() + 1).padStart(2, '0')}-${String(dEnd.getDate()).padStart(2, '0')}T23:59:59`;

    const label = String(dStart.getDate()).padStart(2, '0');
    const startMonthShort = dStart.toLocaleString('en-US', { month: 'short' });
    const endMonthShort = dEnd.toLocaleString('en-US', { month: 'short' });

    const period =
      startISO === endISO.slice(0, 10)
        ? `${dStart.getDate()} ${startMonthShort} ${dStart.getFullYear()}`
        : `${dStart.getDate()} ${startMonthShort} – ${dEnd.getDate()} ${endMonthShort} ${dEnd.getFullYear()}`;

    return {
      startDay: startISO,
      endDay: endISO.slice(0, 10),
      label,
      period,
    };
  });

  const intervalTotals = intervalRanges.map((r) => {
    let income = 0;
    let outcome = 0;
    for (const tx of txs) {
      // Compare LOCAL day keys on both sides: mixing a day key with a full
      // timestamp (or a UTC-stamped row) buckets the row on the wrong day.
      const txDay = tx.date ? localDayFromTimestamp(tx.date) : '';
      if (txDay && txDay >= r.startDay && txDay <= r.endDay) {
        if (tx.type === 'income') income += Number(tx.amount) || 0;
        else if (tx.type === 'expense') outcome += Number(tx.amount) || 0;
      }
    }
    return {
      label: r.label,
      period: r.period,
      income,
      outcome,
    };
  });

  const maxVal = Math.max(...intervalTotals.map((d) => Math.max(d.income, d.outcome)), 0);

  return intervalTotals.map((d) => ({
    label: d.label,
    period: d.period,
    incomePct: maxVal > 0 ? Math.round((d.income / maxVal) * 85) : 0,
    outcomePct: maxVal > 0 ? Math.round((d.outcome / maxVal) * 85) : 0,
  }));
}

function createBezierPath(
  points: { x: number; y: number }[],
  minY?: number,
  maxY?: number
): string {
  const validPoints = points.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (validPoints.length === 0) return '';
  if (validPoints.length === 1) return `M ${validPoints[0].x} ${validPoints[0].y}`;

  const clampY = (y: number) => {
    let next = y;
    if (typeof minY === 'number') next = Math.max(minY, next);
    if (typeof maxY === 'number') next = Math.min(maxY, next);
    return next;
  };

  let d = `M ${validPoints[0].x} ${validPoints[0].y}`;
  for (let i = 0; i < validPoints.length - 1; i++) {
    const p0 = validPoints[i === 0 ? 0 : i - 1];
    const p1 = validPoints[i];
    const p2 = validPoints[i + 1];
    const p3 = validPoints[i + 2 < validPoints.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) / 4.8;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 4.8);
    const cp2x = p2.x - (p3.x - p1.x) / 4.8;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 4.8);

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function SpendingChart({
  initialRange = 'Month',
  transactions: propTransactions,
}: SpendingChartProps) {
  const storeTransactions = useFinanceStore((s) => s.transactions);
  const cycleStartDay = useFinanceStore((s) => s.cycleStartDay);
  const txs = propTransactions ?? storeTransactions;

  const [range, setRange] = useState<ChartRange>(initialRange);
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(windowWidth - 40);

  // Active highlighted point index: null when not hovered/pressed
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [isTooltipVisible, setIsTooltipVisible] = useState<boolean>(false);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rawData = React.useMemo(() => {
    return range === 'Month' ? computeMonthData(txs, cycleStartDay) : computeWeekData(txs);
  }, [range, txs, cycleStartDay]);

  const handleRangeChange = (newRange: ChartRange) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }
    setRange(newRange);
    setActiveIndex(null);
    setIsTooltipVisible(false);
  };

  const handleHoverIn = (idx: number) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setActiveIndex(idx);
    setIsTooltipVisible(true);
  };

  const handleHoverOut = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }
    hoverTimeoutRef.current = setTimeout(() => {
      setIsTooltipVisible(false);
      setActiveIndex(null);
    }, 90);
  };

  const handlePressPoint = (idx: number) => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    if (isTooltipVisible && activeIndex === idx) {
      setIsTooltipVisible(false);
      setActiveIndex(null);
    } else {
      setActiveIndex(idx);
      setIsTooltipVisible(true);
    }
  };

  const handleTouchScrub = (evt: GestureResponderEvent) => {
    const touchX = evt.nativeEvent.locationX;
    const index = Math.round((touchX - plotLeft) / stepX);
    const clampedIndex = Math.max(0, Math.min(rawData.length - 1, index));
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setActiveIndex(clampedIndex);
    setIsTooltipVisible(true);
  };

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);

  // Fade-in animation on range switch
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const tooltipAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced) {
        fadeAnim.setValue(1);
        return;
      }
      fadeAnim.setValue(0);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 350,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    });
  }, [range, fadeAnim]);

  useEffect(() => {
    if (isTooltipVisible) {
      Animated.timing(tooltipAnim, {
        toValue: 1,
        duration: 150,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    } else {
      Animated.timing(tooltipAnim, {
        toValue: 0,
        duration: 100,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
  }, [isTooltipVisible, tooltipAnim]);

  // Strict Geometry & Boundaries Calculation
  const cardPaddingH = 20;
  const innerWidth = Math.max(160, containerWidth - cardPaddingH * 2);
  const yAxisWidth = 34;
  const chartWidth = Math.max(120, innerWidth - yAxisWidth);

  const plotLeft = 8;
  const plotRight = chartWidth - 12; // Keeps line inside with breathing room from right card edge
  const plotWidth = plotRight - plotLeft;
  const plotTop = 14;
  const plotBottom = 152;
  const plotHeight = plotBottom - plotTop;
  const svgHeight = 168;

  // Y-axis steps: 100%, 75%, 50%, 25%, 0%
  const ySteps = [100, 75, 50, 25, 0];
  const getYPos = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return plotBottom - (clamped / 100) * plotHeight;
  };

  // Coordinates for curves
  const numPoints = rawData.length;
  const stepX = plotWidth / (numPoints - 1);

  const incomePoints = rawData.map((d, i) => {
    const clamped = Math.max(0, Math.min(100, d.incomePct));
    return {
      x: plotLeft + i * stepX,
      y: plotBottom - (clamped / 100) * plotHeight,
    };
  });

  const outcomePoints = rawData.map((d, i) => {
    const clamped = Math.max(0, Math.min(100, d.outcomePct));
    return {
      x: plotLeft + i * stepX,
      y: plotBottom - (clamped / 100) * plotHeight,
    };
  });

  // Bézier path strings (clamped to the plot bounds so splines never dip below 0%)
  const incomeLinePath = createBezierPath(incomePoints, plotTop, plotBottom);
  const outcomeLinePath = createBezierPath(outcomePoints, plotTop, plotBottom);

  const incomeAreaPath =
    incomePoints.length > 0
      ? `${incomeLinePath} L ${incomePoints[incomePoints.length - 1].x} ${plotBottom} L ${incomePoints[0].x} ${plotBottom} Z`
      : '';

  const outcomeAreaPath =
    outcomePoints.length > 0
      ? `${outcomeLinePath} L ${outcomePoints[outcomePoints.length - 1].x} ${plotBottom} L ${outcomePoints[0].x} ${plotBottom} Z`
      : '';

  // Active highlighted point coordinates
  const safeActiveIndex =
    activeIndex !== null && activeIndex >= 0 && activeIndex < rawData.length
      ? activeIndex
      : null;
  const activePoint = safeActiveIndex !== null ? rawData[safeActiveIndex] : null;
  const activeX = safeActiveIndex !== null ? plotLeft + safeActiveIndex * stepX : 0;
  const activeIncomeY =
    safeActiveIndex !== null ? incomePoints[safeActiveIndex]?.y ?? getYPos(60) : 0;
  const activeOutcomeY =
    safeActiveIndex !== null ? outcomePoints[safeActiveIndex]?.y ?? getYPos(20) : 0;

  // Floating tooltip position: dynamically placed to left or right without clipping
  const tooltipWidth = 144;
  const isRightHalf =
    safeActiveIndex !== null && safeActiveIndex >= Math.floor(rawData.length / 2);
  const rawTooltipLeft = isRightHalf
    ? activeX - tooltipWidth - 12
    : activeX + 12;
  const tooltipLeft = Math.max(0, Math.min(chartWidth - tooltipWidth, rawTooltipLeft));
  const tooltipTop = Math.max(6, Math.min(plotBottom - 80, activeIncomeY - 34));

  return (
    <View
      style={styles.card}
      onTouchEnd={() => {
        if (isTooltipVisible) {
          setIsTooltipVisible(false);
          setActiveIndex(null);
        }
      }}
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}>
      {/* ── Header Row ── */}
      <View style={styles.headerRow}>
        {/* Left: Title & Legend */}
        <View style={styles.titleCol}>
          <View style={styles.titleWithBadge}>
            <Text style={styles.cardTitle}>Transaction Overview</Text>
          </View>
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: Theme.colors.statusBlue }]} />
              <Text style={styles.legendText}>Income</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: Theme.colors.chartSteel }]} />
              <Text style={styles.legendText}>Outcome</Text>
            </View>
          </View>
        </View>

        {/* Right: Week / Month toggle pill */}
        <View style={styles.rangeSelector}>
          <TouchableOpacity
            style={[styles.rangeOption, range === 'Week' && styles.rangeOptionActive]}
            onPress={() => handleRangeChange('Week')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: range === 'Week' }}
            accessibilityLabel="Week overview">
            <Text style={[styles.rangeText, range === 'Week' && styles.rangeTextActive]}>
              Week
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.rangeOption, range === 'Month' && styles.rangeOptionActive]}
            onPress={() => handleRangeChange('Month')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: range === 'Month' }}
            accessibilityLabel="Month overview">
            <Text style={[styles.rangeText, range === 'Month' && styles.rangeTextActive]}>
              Month
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Chart Container with Y-Axis & SVG Curves ── */}
      <Animated.View style={[styles.chartContainer, { width: innerWidth, opacity: fadeAnim }]}>
        {/* Y-Axis Step Labels */}
        <View style={[styles.yAxisCol, { width: yAxisWidth, height: svgHeight }]}>
          {ySteps.map((step) => (
            <Text
              key={step}
              style={[
                styles.yAxisLabel,
                {
                  position: 'absolute',
                  top: getYPos(step) - 7,
                  right: 4,
                },
              ]}>
              {`${step}%`}
            </Text>
          ))}
        </View>

        {/* SVG Drawing Area */}
        <View style={[styles.svgArea, { width: chartWidth, height: svgHeight }]}>
          <Svg width={chartWidth} height={svgHeight}>
            <Defs>
              {/* Income Blue Gradient Fill */}
              <LinearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={Theme.colors.statusBlue} stopOpacity="0.45" />
                <Stop offset="45%" stopColor={Theme.colors.chartBlue} stopOpacity="0.20" />
                <Stop offset="100%" stopColor={Theme.colors.chartBlueLight} stopOpacity="0.0" />
              </LinearGradient>

              {/* Outcome Light-Blue Gradient Fill */}
              <LinearGradient id="outcomeGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={Theme.colors.chartBlueSoft} stopOpacity="0.30" />
                <Stop offset="55%" stopColor={Theme.colors.chartBlueFaint} stopOpacity="0.10" />
                <Stop offset="100%" stopColor={Theme.colors.chartBlueTint} stopOpacity="0.0" />
              </LinearGradient>
            </Defs>

            {/* Horizontal Faint Dashed Grid Lines */}
            {ySteps.map((step) => {
              const y = getYPos(step);
              return (
                <Line
                  key={`grid-${step}`}
                  x1={plotLeft}
                  y1={y}
                  x2={plotRight}
                  y2={y}
                  stroke={Theme.colors.surfaceSlate}
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
              );
            })}

            {/* Shaded Area: Outcome (lower layer) */}
            {outcomeAreaPath ? (
              <Path d={outcomeAreaPath} fill="url(#outcomeGrad)" />
            ) : null}

            {/* Shaded Area: Income (upper layer) */}
            {incomeAreaPath ? (
              <Path d={incomeAreaPath} fill="url(#incomeGrad)" />
            ) : null}

            {/* Outcome Curve: Soft Slate-Blue Line */}
            {outcomeLinePath ? (
              <Path
                d={outcomeLinePath}
                fill="none"
                stroke={Theme.colors.chartBlueSoft}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {/* Income Curve: Vibrant Dark Blue Line */}
            {incomeLinePath ? (
              <Path
                d={incomeLinePath}
                fill="none"
                stroke={Theme.colors.statusBlue}
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {/* Vertical Dotted Indicator Line - Shown ONLY when active / hovered */}
            {isTooltipVisible && safeActiveIndex !== null ? (
              <Line
                x1={activeX}
                y1={plotTop}
                x2={activeX}
                y2={plotBottom}
                stroke={Theme.colors.chartGridSoft}
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
            ) : null}

            {/* Anchor Ring Dot on Outcome Curve - Shown ONLY when active / hovered */}
            {isTooltipVisible && safeActiveIndex !== null ? (
              <Circle
                cx={activeX}
                cy={activeOutcomeY}
                r={4}
                fill={Theme.colors.white}
                stroke={Theme.colors.chartSteel}
                strokeWidth={2}
              />
            ) : null}

            {/* Anchor Ring Dot on Income Curve - Shown ONLY when active / hovered */}
            {isTooltipVisible && safeActiveIndex !== null ? (
              <Circle
                cx={activeX}
                cy={activeIncomeY}
                r={4.5}
                fill={Theme.colors.white}
                stroke={Theme.colors.statusBlue}
                strokeWidth={2.2}
              />
            ) : null}
          </Svg>

          {/* Interactive Hit Columns for Hover (Web) & Touch Drag Scrubbing (Mobile) */}
          <View
            style={[StyleSheet.absoluteFill, { pointerEvents: 'box-none' }]}
            onTouchStart={handleTouchScrub}
            onTouchMove={handleTouchScrub}>
            {rawData.map((d, i) => {
              const colLeft = i === 0 ? 0 : plotLeft + (i - 0.5) * stepX;
              const colRight =
                i === rawData.length - 1 ? chartWidth : plotLeft + (i + 0.5) * stepX;
              const colWidth = Math.max(10, colRight - colLeft);

              return (
                <Pressable
                  key={`hit-${d.label}-${i}`}
                  style={[
                    styles.hitColumn,
                    {
                      left: colLeft,
                      width: colWidth,
                    },
                  ]}
                  onHoverIn={() => handleHoverIn(i)}
                  onHoverOut={handleHoverOut}
                  onPress={() => handlePressPoint(i)}
                  accessibilityRole="button"
                  accessibilityLabel={`${d.label}: Income ${d.incomePct}%, Outcome ${d.outcomePct}%`}
                />
              );
            })}
          </View>

          {/* Floating Tooltip Card - Shown ONLY when hovered or pressed, NOT permanently fixed */}
          {isTooltipVisible && safeActiveIndex !== null && activePoint ? (
            <Animated.View
              style={[
                styles.tooltipCard,
                {
                  top: tooltipTop,
                  left: tooltipLeft,
                  opacity: tooltipAnim,
                  pointerEvents: 'none',
                },
              ]}>
              <Text style={styles.tooltipTitle}>{activePoint.period}</Text>
              {/* Income Row */}
              <View style={styles.tooltipRow}>
                <View style={styles.tooltipLeftCol}>
                  <View style={[styles.tooltipDot, { backgroundColor: Theme.colors.statusBlue }]} />
                  <Text style={styles.tooltipLabel}>Income</Text>
                </View>
                <Text style={styles.tooltipValue}>{`${activePoint.incomePct}%`}</Text>
              </View>
              {/* Outcome Row */}
              <View style={styles.tooltipRow}>
                <View style={styles.tooltipLeftCol}>
                  <View style={[styles.tooltipDot, { backgroundColor: Theme.colors.chartSteel }]} />
                  <Text style={styles.tooltipLabel}>Outcome</Text>
                </View>
                <Text style={styles.tooltipValue}>{`${activePoint.outcomePct}%`}</Text>
              </View>
            </Animated.View>
          ) : null}
        </View>
      </Animated.View>

      {/* ── X-Axis Month / Day Labels ── */}
      <View style={[styles.xAxisRow, { width: innerWidth }]}>
        {/* Spacer aligning with y-axis column */}
        <View style={{ width: yAxisWidth }} />

        {/* Labels track aligned with SVG plotting area */}
        <View style={[styles.xAxisTrack, { width: chartWidth }]}>
          {rawData.map((item, idx) => {
            const pointX = plotLeft + idx * stepX;
            const labelLeft = Math.max(0, Math.min(chartWidth - 36, pointX - 18));
            const isActive = isTooltipVisible && activeIndex === idx;

            return (
              <Pressable
                key={`label-${item.label}-${idx}`}
                style={[
                  styles.xAxisItem,
                  {
                    left: labelLeft,
                  },
                ]}
                onHoverIn={() => handleHoverIn(idx)}
                onHoverOut={handleHoverOut}
                onPress={() => handlePressPoint(idx)}
                accessibilityRole="button"
                accessibilityLabel={item.label}>
                <Text
                  style={[
                    styles.xAxisLabel,
                    isActive && styles.xAxisLabelActive,
                  ]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Theme.colors.white,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Theme.colors.surfaceSlate,
    overflow: 'hidden',
    ...Theme.shadowStyles.soft,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  titleCol: {
    flex: 1,
  },
  cardTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 17.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.3,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 6,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSteel,
  },
  /* Sleek Week / Month toggle in matching design */
  rangeSelector: {
    flexDirection: 'row',
    backgroundColor: Theme.colors.surfaceFaint,
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    marginLeft: 12,
  },
  rangeOption: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 9,
  },
  rangeOptionActive: {
    backgroundColor: Theme.colors.white,
    ...Theme.shadowStyles.soft,
    elevation: 1,
  },
  rangeText: {
    fontSize: 12.5,
    fontFamily: Theme.font.medium,
    color: Theme.colors.textSubtle,
  },
  rangeTextActive: {
    color: Theme.colors.textDark,
    fontFamily: Theme.font.bold,
  },
  /* Chart Canvas Layout */
  chartContainer: {
    flexDirection: 'row',
    position: 'relative',
    height: 168,
    overflow: 'hidden',
  },
  yAxisCol: {
    position: 'relative',
  },
  yAxisLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.placeholder,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  svgArea: {
    position: 'relative',
    overflow: 'hidden',
  },
  hitColumn: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  /* Floating Tooltip Card matching Reference Image */
  tooltipCard: {
    position: 'absolute',
    width: 144,
    backgroundColor: Theme.colors.white,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Theme.colors.surfaceSlate,
    boxShadow: `0px 4px 10px ${withAlpha(Theme.colors.textDark, 0.08)}`,
    zIndex: 10,
  },
  tooltipTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: Theme.colors.textDark,
    marginBottom: 6,
  },
  tooltipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 2.5,
  },
  tooltipLeftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tooltipDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  tooltipLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textSteel,
  },
  tooltipValue: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.textDark,
    fontVariant: ['tabular-nums'],
  },
  /* Bottom X-Axis Labels */
  xAxisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    height: 24,
  },
  xAxisTrack: {
    position: 'relative',
    height: 24,
  },
  xAxisItem: {
    position: 'absolute',
    width: 36,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  xAxisLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.2,
  },
  xAxisLabelActive: {
    color: Theme.colors.statusBlue,
    fontFamily: Theme.font.bold,
  },
});

export default SpendingChart;
