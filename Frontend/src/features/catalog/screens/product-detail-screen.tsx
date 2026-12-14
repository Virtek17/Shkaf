import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useCatalogProduct, formatCatalogPrice, formatCatalogMoney, tariffPeriodLabel, availabilityMessage, type CatalogTariff } from "@/entities/product";
import { ProductGallery } from "../components/product-gallery";
import { ScreenFrame } from "@/shared/layout/screen-frame";
import { uiColors, uiSpacing } from "@/shared/theme/terem-tokens";
import { Fonts } from "@/shared/theme/theme";
import { useTheme } from "@/shared/theme/use-theme";
import { FailureState } from "@/shared/ui/failure-state";
import { TeremButton } from "@/shared/ui/terem-button";
import { TeremChoiceGroup } from "@/shared/ui/terem-choice-group";
import { TeremText } from "@/shared/ui/terem-text";

export function ProductDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = typeof params.id === "string" ? params.id : "";
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const [period, setPeriod] = useState<CatalogTariff['periodCode']>('hour');
  const { data: product, loading, error, reload } = useCatalogProduct(id);
  const selectedTariff = product?.tariffs.find(tariff => tariff.periodCode === period) ?? product?.tariffs[0];
  const available = product?.availability.status === 'available';
  const statusColor = available ? uiColors.success : uiColors.orange;
  const sectionBorder = { borderTopColor: theme.text };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  if (!product && loading)
    return (
      <ScreenFrame>
        <FailureState title="Загружаем товар…" />
      </ScreenFrame>
    );
  if (!product && error)
    return (
      <ScreenFrame>
        <FailureState
          title="Товар недоступен"
          message="Не удалось загрузить товар. Проверьте соединение и повторите попытку."
          onRetry={reload}
        />
      </ScreenFrame>
    );

  return (
    <ScreenFrame>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: uiSpacing.sm,
            paddingBottom: insets.bottom + uiSpacing.xl,
          },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            onPress={goBack}
            accessibilityRole="button"
            accessibilityLabel="Назад в каталог"
            style={styles.backButton}
          >
            <Text style={[styles.backArrow, { color: theme.text }]}>←</Text>
          </Pressable>
          <TeremText variant="caption" style={styles.headerCode}>
            ВЕЩЬ / {product?.displayCode ?? "—"}
          </TeremText>
          <TeremText
            variant="caption"
            style={[styles.detailCode, { color: theme.textSecondary }]}
          >
            DETAIL / 01
          </TeremText>
        </View>

        {product ? (
          <>
            <TeremText variant="section" style={styles.title}>
              {product.name}
            </TeremText>
            <ProductGallery key={`${product.id}:${JSON.stringify(product.photoUrls)}`} urls={product.photoUrls} name={product.name} />
            <TeremButton compact label="Обновить" variant="secondary" onPress={reload} />
            <TeremText variant="caption">{product.pickupPoint.name} · {product.pickupPoint.address}</TeremText>

            <View style={styles.priceRow}>
              <TeremText variant="section" accent style={styles.hourlyPrice}>
                {formatCatalogPrice(product.startingPrice)}
              </TeremText>
              <View style={styles.availability}>
                <View
                  style={[styles.statusDot, { backgroundColor: statusColor }]}
                />
                <TeremText variant="label">
                  {availabilityMessage(product)}
                </TeremText>
              </View>
            </View>
            <TeremText style={styles.description}>
              {product.description}
            </TeremText>

            <View style={[styles.section, styles.heavyBorder, sectionBorder]}>
              <TeremText variant="cardTitle" style={styles.sectionTitle}>
                В комплекте
              </TeremText>
              {product.kit.length ? product.kit.map(row => <TeremText key={row.id}>{row.name} — {row.quantity} шт.</TeremText>) : <TeremText>Комплект не указан.</TeremText>}
            </View>

            <View style={[styles.section, sectionBorder]}>
              <TeremText variant="cardTitle" style={styles.sectionTitle}>
                О вещи
              </TeremText>
              <View style={styles.attributeRow}>
                <TeremText style={{ color: theme.textSecondary }}>
                  Состояние
                </TeremText>
                <TeremText variant="label" style={styles.attributeValue}>
                  {product.condition.label}
                </TeremText>
              </View>
              {product.condition.details ? (
                <TeremText
                  variant="caption"
                  style={{ color: theme.textSecondary }}
                >
                  {product.condition.details}
                </TeremText>
              ) : null}

            </View>

            <View style={[styles.section, sectionBorder]}>
              <TeremText variant="cardTitle" style={styles.sectionTitle}>
                Срок аренды
              </TeremText>
              {product.tariffs.length ? <TeremChoiceGroup
                options={product.tariffs.map(tariff => ({ value: tariff.periodCode, label: tariffPeriodLabel(tariff) }))}
                value={selectedTariff!.periodCode}
                onChange={setPeriod}
                accessibilityLabel="Срок аренды"
              /> : <TeremText>Действующих тарифов пока нет.</TeremText>}
            </View>

            <View style={[styles.totalRow, sectionBorder]}>
              <TeremText variant="cardTitle" style={styles.sectionTitle}>
                Итого
              </TeremText>
              <TeremText variant="section" accent>
                {selectedTariff ? formatCatalogMoney(selectedTariff.amountMinor) : "—"}
              </TeremText>
            </View>
            <TeremButton
              label={available ? "Взять в аренду" : "Недоступно"}
              trailingArrow
              disabled
            />
            <TeremText
              variant="caption"
              style={[styles.footnote, { color: theme.textSecondary }]}
            >
              {available
                ? "Оформление аренды скоро станет доступно."
                : availabilityMessage(product)}
            </TeremText>
          </>
        ) : (
          <View style={styles.notFound}>
            <TeremText variant="section">Товар не найден</TeremText>
            <TeremButton
              label="В каталог"
              onPress={() => router.replace("/")}
            />
          </View>
        )}
      </ScrollView>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: uiSpacing.md },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: uiSpacing.sm,
    marginBottom: uiSpacing.lg,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: -8,
  },
  backArrow: { fontSize: 28 },
  headerCode: { fontFamily: Fonts.mono, fontWeight: "700", flex: 1 },
  detailCode: { fontFamily: Fonts.mono, fontSize: 10 },
  title: {
    fontSize: 24,
    lineHeight: 38,
    textTransform: "uppercase",
    marginBottom: uiSpacing.md,
  },
  priceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: uiSpacing.sm,
    marginTop: uiSpacing.md,
  },
  hourlyPrice: { fontSize: 25, lineHeight: 36 },

  availability: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 11, height: 11, borderRadius: 6 },
  description: { marginTop: uiSpacing.xs, marginBottom: uiSpacing.lg },
  section: {
    borderTopWidth: 2,
    paddingVertical: uiSpacing.md,
    gap: uiSpacing.sm,
  },
  heavyBorder: { borderTopWidth: 4 },
  sectionTitle: { fontSize: 18, lineHeight: 24, textTransform: "uppercase" },
  attributeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: uiSpacing.md,
    justifyContent: "space-between",
  },
  attributeValue: { flexShrink: 1, textAlign: "right" },
  totalRow: {
    borderTopWidth: 2,
    paddingVertical: uiSpacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: uiSpacing.md,
  },
  footnote: { marginTop: uiSpacing.md, textAlign: "center" },
  notFound: { gap: uiSpacing.xl },
});
