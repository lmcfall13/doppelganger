import type { ParamListBase } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

/** What every screen is given. `navigation.navigate('Name')` opens another screen. */
export type ScreenProps = NativeStackScreenProps<ParamListBase>;
