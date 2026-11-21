import { StyleSheet, Text, View } from 'react-native';

export default function StatRow({ label, value }: { label: string; value: number | string }) {
  return (
    <View style={styles.row}>
      <Text>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  value: { fontWeight: '600' },
});
