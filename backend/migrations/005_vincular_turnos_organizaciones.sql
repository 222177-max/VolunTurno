
USE volunturno;

-- Agregar la organización a cada turno.
-- La columna permite NULL temporalmente
-- para conservar compatibilidad con el backend actual.

ALTER TABLE turnos
ADD COLUMN id_organizacion INT NULL,
ADD INDEX idx_turnos_organizacion_fecha
    (id_organizacion, fecha),
ADD CONSTRAINT fk_turnos_organizacion
    FOREIGN KEY (id_organizacion)
    REFERENCES organizaciones(id_organizacion);

-- Vincular los turnos existentes de Anderson
-- con la organización Rescate Verde.

UPDATE turnos t
INNER JOIN organizaciones o
    ON o.codigo = 'RESCATE-VERDE'
    AND o.id_coordinador = t.id_coordinador
SET t.id_organizacion = o.id_organizacion
WHERE t.id_coordinador = 1
  AND t.id_organizacion IS NULL;
