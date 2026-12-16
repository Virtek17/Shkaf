import { Keyboard, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { SearchField } from '@/shared/ui/search-field';
import { TeremChoiceGroup } from '@/shared/ui/terem-choice-group';
import { catalogCategories, type CatalogCategory } from '../model/catalog-filter';

type CategoryProps = {
  compact: boolean;
  categoryColumns: number;
  category: CatalogCategory;
  onCategoryChange: (value: CatalogCategory) => void;
};

type SearchProps = {
  query: string;
  onQueryChange: (value: string) => void;
  loading: boolean;
  onRefresh: () => void;
};

export type CatalogFilterProps = CategoryProps & SearchProps;

const categoryGlyphs: Record<CatalogCategory, React.ReactNode> = {
  all: <Path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />,
  technology: <Path d="M14 2 4 14h7l-1 8L20 10h-7Z" />,
  leisure: <>
    <Circle cx={12} cy={12} r={4} />
    <Path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
  </>,
  repair: <Path d="M21 5.5 17 9l-3-3 3.5-4A6 6 0 0 0 10 9.5L2 17.5 6.5 22l8-8A6 6 0 0 0 21 5.5Z" />,
  sport: <>
    <Circle cx={12} cy={12} r={9.5} />
    <Path d="M2.5 12h19M12 2.5v19M5.5 5a12 12 0 0 1 0 14M18.5 5a12 12 0 0 0 0 14" />
  </>,
  hobby: <>
    <Path d="M2 7h5l2-3h6l2 3h5v13H2Z" />
    <Circle cx={12} cy={13} r={4} />
  </>,
};

function categoryIcon(category: CatalogCategory, color: string) {
  return (
    <Svg aria-hidden={true} width={18} height={18} viewBox="0 0 24 24" fill="none"
      stroke={color} strokeWidth={2} strokeLinejoin="miter" strokeLinecap="square">
      {categoryGlyphs[category]}
    </Svg>
  );
}

export function CatalogCategories({ compact, categoryColumns, category, onCategoryChange }: CategoryProps) {
  return (
    <TeremChoiceGroup
      accessibilityLabel="Категория"
      columns={categoryColumns}
      options={catalogCategories}
      value={category}
      renderIcon={compact ? undefined : categoryIcon}
      onChange={next => { Keyboard.dismiss(); onCategoryChange(next); }}
    />
  );
}

export function CatalogSearch({ query, onQueryChange, loading, onRefresh, autoFocus, onSubmit }:
  SearchProps & { autoFocus?: boolean; onSubmit?: () => void }) {
  return <SearchField value={query} onChangeText={onQueryChange} placeholder="Найти вещь"
    loading={loading} onRefresh={onRefresh} autoFocus={autoFocus} onSubmit={onSubmit} />;
}

export function CatalogFilters(props: CatalogFilterProps) {
  const theme = useTheme();
  return (
    <View style={[styles.filters, { backgroundColor: theme.background }]}>
      <CatalogSearch {...props} />
      <CatalogCategories {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { gap: uiSpacing.sm, paddingBottom: uiSpacing.sm },
});
