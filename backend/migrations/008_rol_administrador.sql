-- Amplía el esquema original sin cambiar los roles de cuentas existentes.
-- Compatible con la definición de usuarios de 001 y el ajuste local ya aplicado.
ALTER TABLE usuarios
  MODIFY COLUMN rol ENUM('coordinador','voluntario','personal','admin')
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL;
