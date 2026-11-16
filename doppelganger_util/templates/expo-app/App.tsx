import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { screens } from './src/screens';

const Stack = createNativeStackNavigator();
const navigation = createNavigationContainerRef<ParamListBase>();

// Lets Doppelgänger's Workstation show a screen in its phone, where clicks only inspect.
// Returns false until the app is ready, so the Workstation tries again.
if (typeof window !== 'undefined') {
  (window as Window & { __doppelganger?: { show(name: string): boolean } }).__doppelganger = {
    show(name) {
      if (!navigation.isReady()) return false;
      navigation.reset({ index: 0, routes: [{ name }] });
      return true;
    },
  };
}

// Every screen in src/screens/index.ts, in order. The first one opens first.
export default function App() {
  return (
    <NavigationContainer ref={navigation}>
      <Stack.Navigator>
        {screens.map((screen) => (
          <Stack.Screen key={screen.name} name={screen.name} component={screen.component} options={{ title: screen.title }} />
        ))}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
