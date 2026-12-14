import { Text } from "react-native";

// fontSize, lineHeight e fontWeight literais: sempre diagnostico.
export const A = () => <Text style={{ fontSize: 15 }} />;
export const B = () => <Text style={{ fontWeight: "700" }} />;
export const C = () => <Text style={{ lineHeight: 22 }} />;

// Valores vindos de token não são literais: sem diagnóstico.
export const D = (papel: { size: number }) => (
  <Text style={{ fontSize: papel.size }} />
);
