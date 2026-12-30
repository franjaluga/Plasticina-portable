export type FinancialRatioFormat = 'veces' | 'porcentaje' | 'dinero' | 'dias';

export interface FinancialRatioGroupDef {
  id: string;
  label: string;
}

export interface FinancialRatioDef {
  id: string;
  groupId: string;
  label: string;
  formula: string;
  reemplazo: string;
  format: FinancialRatioFormat;
  inputIds: string[];
}

export const FINANCIAL_RATIO_GROUPS: FinancialRatioGroupDef[] = [
  { id: 'liquidez', label: 'Liquidez' },
  { id: 'endeudamiento', label: 'Endeudamiento y solvencia' },
  { id: 'actividad', label: 'Actividad y gestión' },
  { id: 'rentabilidad', label: 'Rentabilidad' },
  { id: 'cobertura', label: 'Cobertura' },
];

export const FINANCIAL_RATIOS: FinancialRatioDef[] = [
  {
    id: 'razon_corriente',
    groupId: 'liquidez',
    label: 'Razón corriente',
    formula: 'Activos corrientes ÷ Pasivos corrientes',
    reemplazo: '{activo_corriente} ÷ {pasivo_corriente}',
    format: 'veces',
    inputIds: ['activo_corriente', 'pasivo_corriente'],
  },
  {
    id: 'prueba_acida',
    groupId: 'liquidez',
    label: 'Prueba ácida',
    formula: '(Activos corrientes − Inventarios) ÷ Pasivos corrientes',
    reemplazo: '({activo_corriente} − {inventarios}) ÷ {pasivo_corriente}',
    format: 'veces',
    inputIds: ['activo_corriente', 'inventarios', 'pasivo_corriente'],
  },
  {
    id: 'razon_efectivo',
    groupId: 'liquidez',
    label: 'Razón de efectivo',
    formula: 'Efectivo y equivalentes ÷ Pasivos corrientes',
    reemplazo: '{efectivo_equivalentes} ÷ {pasivo_corriente}',
    format: 'veces',
    inputIds: ['efectivo_equivalentes', 'pasivo_corriente'],
  },
  {
    id: 'capital_trabajo_neto',
    groupId: 'liquidez',
    label: 'Capital de trabajo neto',
    formula: 'Activos corrientes − Pasivos corrientes',
    reemplazo: '{activo_corriente} − {pasivo_corriente}',
    format: 'dinero',
    inputIds: ['activo_corriente', 'pasivo_corriente'],
  },
  {
    id: 'endeudamiento_total',
    groupId: 'endeudamiento',
    label: 'Endeudamiento total',
    formula: 'Pasivo total ÷ Activo total',
    reemplazo: '{pasivo_total} ÷ {activo_total}',
    format: 'porcentaje',
    inputIds: ['pasivo_total', 'activo_total'],
  },
  {
    id: 'deuda_patrimonio',
    groupId: 'endeudamiento',
    label: 'Deuda a patrimonio',
    formula: 'Pasivo total ÷ Patrimonio total',
    reemplazo: '{pasivo_total} ÷ {patrimonio_total}',
    format: 'veces',
    inputIds: ['pasivo_total', 'patrimonio_total'],
  },
  {
    id: 'concentracion_corriente',
    groupId: 'endeudamiento',
    label: 'Concentración en el pasivo corriente',
    formula: 'Pasivos corrientes ÷ Pasivo total',
    reemplazo: '{pasivo_corriente} ÷ {pasivo_total}',
    format: 'porcentaje',
    inputIds: ['pasivo_corriente', 'pasivo_total'],
  },
  {
    id: 'rotacion_cxc',
    groupId: 'actividad',
    label: 'Rotación de cuentas por cobrar',
    formula: 'Ingresos de actividades ordinarias ÷ Deudores comerciales',
    reemplazo: '{ingresos_ordinarios} ÷ {deudores_comerciales}',
    format: 'veces',
    inputIds: ['ingresos_ordinarios', 'deudores_comerciales'],
  },
  {
    id: 'dias_cobro',
    groupId: 'actividad',
    label: 'Días de cobro',
    formula: 'Días del periodo × Deudores comerciales ÷ Ingresos de actividades ordinarias',
    reemplazo: '{dias_periodo} × {deudores_comerciales} ÷ {ingresos_ordinarios}',
    format: 'dias',
    inputIds: ['dias_periodo', 'deudores_comerciales', 'ingresos_ordinarios'],
  },
  {
    id: 'rotacion_inventarios',
    groupId: 'actividad',
    label: 'Rotación de inventarios',
    formula: 'Costo de ventas ÷ Inventarios',
    reemplazo: '{costo_ventas} ÷ {inventarios}',
    format: 'veces',
    inputIds: ['costo_ventas', 'inventarios'],
  },
  {
    id: 'dias_inventario',
    groupId: 'actividad',
    label: 'Días de inventario',
    formula: 'Días del periodo × Inventarios ÷ Costo de ventas',
    reemplazo: '{dias_periodo} × {inventarios} ÷ {costo_ventas}',
    format: 'dias',
    inputIds: ['dias_periodo', 'inventarios', 'costo_ventas'],
  },
  {
    id: 'rotacion_cxp',
    groupId: 'actividad',
    label: 'Rotación de cuentas por pagar',
    formula: 'Costo de ventas ÷ Acreedores comerciales',
    reemplazo: '{costo_ventas} ÷ {acreedores_comerciales}',
    format: 'veces',
    inputIds: ['costo_ventas', 'acreedores_comerciales'],
  },
  {
    id: 'dias_pago',
    groupId: 'actividad',
    label: 'Días de pago',
    formula: 'Días del periodo × Acreedores comerciales ÷ Costo de ventas',
    reemplazo: '{dias_periodo} × {acreedores_comerciales} ÷ {costo_ventas}',
    format: 'dias',
    inputIds: ['dias_periodo', 'acreedores_comerciales', 'costo_ventas'],
  },
  {
    id: 'rotacion_activos',
    groupId: 'actividad',
    label: 'Rotación de activos totales',
    formula: 'Ingresos de actividades ordinarias ÷ Activo total',
    reemplazo: '{ingresos_ordinarios} ÷ {activo_total}',
    format: 'veces',
    inputIds: ['ingresos_ordinarios', 'activo_total'],
  },
  {
    id: 'margen_bruto',
    groupId: 'rentabilidad',
    label: 'Margen bruto',
    formula: 'Ganancia bruta ÷ Ingresos de actividades ordinarias',
    reemplazo: '{ganancia_bruta} ÷ {ingresos_ordinarios}',
    format: 'porcentaje',
    inputIds: ['ganancia_bruta', 'ingresos_ordinarios'],
  },
  {
    id: 'margen_antes_impuesto',
    groupId: 'rentabilidad',
    label: 'Margen antes de impuestos',
    formula: 'Ganancias antes de impuesto ÷ Ingresos de actividades ordinarias',
    reemplazo: '{ganancias_antes_impuesto} ÷ {ingresos_ordinarios}',
    format: 'porcentaje',
    inputIds: ['ganancias_antes_impuesto', 'ingresos_ordinarios'],
  },
  {
    id: 'margen_neto',
    groupId: 'rentabilidad',
    label: 'Margen neto',
    formula: 'Resultado del ejercicio ÷ Ingresos de actividades ordinarias',
    reemplazo: '{resultado_ejercicio} ÷ {ingresos_ordinarios}',
    format: 'porcentaje',
    inputIds: ['resultado_ejercicio', 'ingresos_ordinarios'],
  },
  {
    id: 'roa',
    groupId: 'rentabilidad',
    label: 'ROA (rentabilidad del activo)',
    formula: 'Resultado del ejercicio ÷ Activo total',
    reemplazo: '{resultado_ejercicio} ÷ {activo_total}',
    format: 'porcentaje',
    inputIds: ['resultado_ejercicio', 'activo_total'],
  },
  {
    id: 'roe',
    groupId: 'rentabilidad',
    label: 'ROE (rentabilidad del patrimonio)',
    formula: 'Resultado del ejercicio ÷ Patrimonio total',
    reemplazo: '{resultado_ejercicio} ÷ {patrimonio_total}',
    format: 'porcentaje',
    inputIds: ['resultado_ejercicio', 'patrimonio_total'],
  },
  {
    id: 'cobertura_intereses',
    groupId: 'cobertura',
    label: 'Cobertura de intereses',
    formula: '(Ganancias antes de impuesto + Costos financieros − Ingresos financieros) ÷ Costos financieros',
    reemplazo: '({ganancias_antes_impuesto} + {costos_financieros} − {ingresos_financieros}) ÷ {costos_financieros}',
    format: 'veces',
    inputIds: ['ganancias_antes_impuesto', 'costos_financieros', 'ingresos_financieros'],
  },
];
