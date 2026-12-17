/**
 * Remove disabled conditions (conditionEnabledBool === "FALSE" or
 * conditionTrials === 0) and retain a mapping to original condition indices.
 */
export const filterDisabledConditionsFromParsed = (
  data: string[][],
): { data: string[][]; conditionColumnMapping?: number[] } => {
  const conditionEnabledBoolRow = data.find(
    (row: string[]) => row[0]?.trim() === "conditionEnabledBool",
  );
  const conditionTrialsRow = data.find(
    (row: string[]) => row[0]?.trim() === "conditionTrials",
  );
  const isConditionEnabled = (colIndex: number): boolean => {
    if (conditionEnabledBoolRow) {
      const val = conditionEnabledBoolRow[colIndex];
      if (val && val.trim() && val.trim().toUpperCase() === "FALSE")
        return false;
    }
    if (conditionTrialsRow) {
      const val = conditionTrialsRow[colIndex];
      if (val && val.trim() === "0") return false;
    }
    return true;
  };
  const totalConditions = Math.max(...data.map((r) => r.length)) - 1;
  const enabledConditionIndices = [
    0,
    ...Array.from({ length: totalConditions }, (_, i) => i + 1).filter(
      isConditionEnabled,
    ),
  ];
  if (enabledConditionIndices.length === totalConditions + 1) return { data };
  const filteredData = data.map((row: string[]) =>
    enabledConditionIndices.map((colIndex) => row[colIndex] || ""),
  );
  // Raw column index 2 (ie the third column, after the parameter-name and
  // underscore columns) is condition index 0.
  const conditionColumnMapping = enabledConditionIndices
    .slice(2)
    .map((originalColIndex) => originalColIndex - 2);
  return { data: filteredData, conditionColumnMapping };
};
