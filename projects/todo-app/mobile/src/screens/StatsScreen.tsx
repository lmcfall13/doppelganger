import { computeStats } from '@todo/shared';
import { StyleSheet, View } from 'react-native';
import StatRow from '../components/StatRow';
import { useTodos } from '../state/TodosContext';

export default function StatsScreen() {
  const { todos } = useTodos();
  const stats = computeStats(todos);

  return (
    <View style={styles.container}>
      <StatRow label="Total" value={stats.total} />
      <StatRow label="Done" value={stats.done} />
      <StatRow label="Open" value={stats.open} />
      <StatRow label="Percent done" value={`${stats.percentDone}%`} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 8 },
});
