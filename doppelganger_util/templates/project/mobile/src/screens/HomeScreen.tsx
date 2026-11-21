import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export default function HomeScreen({ navigation }: Props) {
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Home</Text>
      {/* Doppelgänger adds links to other screens here */}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, backgroundColor: '#fff' },
  title: { fontSize: 28, fontWeight: '700' },
  link: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#f2f2f7' },
  linkText: { fontSize: 17, color: '#007aff' },
});
