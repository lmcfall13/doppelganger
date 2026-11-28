import { createNativeStackNavigator } from '@react-navigation/native-stack';
import HomeScreen from '../screens/HomeScreen';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Every screen is registered here, with no file-based routing. The first one opens first.
// A screen shown only in some states (after logging in, say) is still registered when
// BUILD_MODE is true (../buildMode.ts), so Doppelgänger's Build tab can show every screen.
export default function RootNavigator() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="Home" component={HomeScreen} options={{ title: 'Home' }} />
    </Stack.Navigator>
  );
}
