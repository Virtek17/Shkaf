import { formatCatalogPrice, type CatalogItem } from '@/entities/product';
import { useRouter } from 'expo-router';
import { ProductPhoto } from './product-photo';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TeremCard } from '@/shared/ui/terem-card';
import { TeremText } from '@/shared/ui/terem-text';
import { uiColors } from '@/shared/theme/terem-tokens';

export function ProductCard({ product: item }: { product: CatalogItem }) {
  const router = useRouter();
  return <Pressable
            style={styles.itemCard}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${formatCatalogPrice(item.startingPrice)}, ${item.availability.status === "available" ? "доступен" : "недоступен"}`}
            onPress={() =>
              router.push({
                pathname: "/product/[id]",
                params: { id: item.id },
              })
            }
          >
            <TeremCard style={styles.cardContent}>
              <View style={styles.productImage}>
                <ProductPhoto uri={item.photoUrl} name={item.name} />
                <View
                  style={[
                    styles.bage,
                    item.availability.status !== "available" && styles.unavailableBadge,
                  ]}
                >
                  <Text
                    style={[
                      styles.bageText,
                      item.availability.status !== "available" && styles.unavailableBadgeText,
                    ]}
                  >
                    {item.availability.status !== "available" ? "НЕДОСТУПНО" : "ДОСТУПНО"}
                  </Text>
                </View>
              </View>

              <TeremText
                style={styles.name}
                variant="cardTitle"
                numberOfLines={2}
                ellipsizeMode="tail"
              >
                {item.name}
              </TeremText>
              <TeremText style={styles.price} accent>
                {formatCatalogPrice(item.startingPrice)}
              </TeremText>
            </TeremCard>
          </Pressable>;
}

const styles = StyleSheet.create({
  itemCard: { flex: 1, minWidth: 0, gap: 8 },
  cardContent: { flex: 1, gap: 8 },
  productImage: { width: "100%", aspectRatio: 1 },
  name: {
    fontSize: 14,
  },
  price: {
    marginTop: "auto",
    fontSize: 14,
    fontWeight: "bold",
  },
  bage: {
    backgroundColor: "#00C840",
    position: "absolute",
    top: 3,
    right: 3,
    // padding: 5,
    paddingBottom: 3,
    paddingTop: 3,
    paddingLeft: 5,
    paddingRight: 5,
  },
  bageText: {
    fontSize: 12,
    color: "#ffffff",
  },
  unavailableBadge: {
    backgroundColor: uiColors.orange,
  },
  unavailableBadgeText: {
    fontWeight: "700",
  },

});
