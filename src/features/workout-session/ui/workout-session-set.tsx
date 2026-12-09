import { useState } from "react";
import { Plus, Minus, Trash2 } from "lucide-react";
import { useI18n } from "locales/client";

import { cn } from "@/shared/lib/utils";
import { AVAILABLE_WORKOUT_SET_TYPES, MAX_WORKOUT_SET_COLUMNS } from "@/shared/constants/workout-set-types";
import { WorkoutSet, WorkoutSetType, WorkoutSetUnit } from "@/features/workout-session/types/workout-set";
import { getWorkoutSetTypeLabels } from "@/features/workout-session/lib/workout-set-labels";
import { Button } from "@/components/ui/button";

interface WorkoutSetRowProps {
  set: WorkoutSet;
  setIndex: number;
  onChange: (setIndex: number, data: Partial<WorkoutSet>) => void;
  onFinish: () => void;
  onRemove: () => void;
}

export function WorkoutSessionSet({ set, setIndex, onChange, onFinish, onRemove }: WorkoutSetRowProps) {
  const t = useI18n();
  const types = set.types || [];
  const typeLabels = getWorkoutSetTypeLabels(t);

  const handleTypeChange = (columnIndex: number) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newTypes = [...types];
    newTypes[columnIndex] = e.target.value as WorkoutSetType;
    onChange(setIndex, { types: newTypes });
  };

  const handleValueIntChange = (columnIndex: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValuesInt = Array.isArray(set.valuesInt) ? [...set.valuesInt] : [];
    newValuesInt[columnIndex] = e.target.value ? parseInt(e.target.value, 10) : 0;
    onChange(setIndex, { valuesInt: newValuesInt });
  };

  // Weights accept decimals (2.5 / 7.5); reps/time stay integers via handleValueIntChange.
  const handleValueWeightChange = (columnIndex: number) => (value: number) => {
    const newValuesInt = Array.isArray(set.valuesInt) ? [...set.valuesInt] : [];
    newValuesInt[columnIndex] = value;
    onChange(setIndex, { valuesInt: newValuesInt });
  };

  const handleValueSecChange = (columnIndex: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValuesSec = Array.isArray(set.valuesSec) ? [...set.valuesSec] : [];
    newValuesSec[columnIndex] = e.target.value ? parseInt(e.target.value, 10) : 0;
    onChange(setIndex, { valuesSec: newValuesSec });
  };

  const handleUnitChange = (columnIndex: number) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newUnits = Array.isArray(set.units) ? [...set.units] : [];
    newUnits[columnIndex] = e.target.value as WorkoutSetUnit;
    onChange(setIndex, { units: newUnits });
  };

  const addColumn = () => {
    if (types.length < MAX_WORKOUT_SET_COLUMNS) {
      const firstAvailableType = AVAILABLE_WORKOUT_SET_TYPES.find((t) => !types.includes(t));
      if (firstAvailableType) {
        const newTypes = [...types, firstAvailableType];
        onChange(setIndex, { types: newTypes });
      }
    }
  };

  const removeColumn = (columnIndex: number) => {
    const newTypes = types.filter((_, idx) => idx !== columnIndex);
    const newValuesInt = Array.isArray(set.valuesInt) ? set.valuesInt.filter((_, idx) => idx !== columnIndex) : [];
    const newValuesSec = Array.isArray(set.valuesSec) ? set.valuesSec.filter((_, idx) => idx !== columnIndex) : [];
    const newUnits = Array.isArray(set.units) ? set.units.filter((_, idx) => idx !== columnIndex) : [];

    onChange(setIndex, {
      types: newTypes,
      valuesInt: newValuesInt,
      valuesSec: newValuesSec,
      units: newUnits,
    });
  };

  const handleEdit = () => {
    onChange(setIndex, { completed: false });
  };

  const renderInputForType = (type: WorkoutSetType, columnIndex: number) => {
    const valuesInt = set.valuesInt || [];
    const valuesSec = set.valuesSec || [];
    const units = set.units || [];

    switch (type) {
      case "TIME":
        return (
          <div className="flex gap-1 w-full">
            <input
              className="border border-black dark:border-slate-700 rounded px-1 h-10 w-1/2 min-w-0 text-base text-center font-bold dark:bg-slate-800 dark:placeholder:text-slate-500"
              disabled={set.completed}
              min={0}
              onChange={handleValueIntChange(columnIndex)}
              pattern="[0-9]*"
              placeholder="min"
              type="number"
              value={valuesInt[columnIndex] ?? ""}
            />
            <input
              className="border border-black dark:border-slate-700 rounded px-1 h-10 w-1/2 min-w-0 text-base text-center font-bold dark:bg-slate-800 dark:placeholder:text-slate-500"
              disabled={set.completed}
              max={59}
              min={0}
              onChange={handleValueSecChange(columnIndex)}
              pattern="[0-9]*"
              placeholder="sec"
              type="number"
              value={valuesSec[columnIndex] ?? ""}
            />
          </div>
        );
      case "WEIGHT":
        return (
          <div className="flex gap-1 w-full items-center">
            <WeightInput
              disabled={set.completed}
              onValueChange={handleValueWeightChange(columnIndex)}
              value={valuesInt[columnIndex]}
            />
            <select
              className="border border-black dark:border-slate-700 rounded px-1 w-1/2 min-w-0 text-base font-bold bg-white dark:bg-slate-800 dark:text-gray-200 h-10"
              disabled={set.completed}
              onChange={handleUnitChange(columnIndex)}
              value={units[columnIndex] ?? "kg"}
            >
              <option value="kg">kg</option>
              <option value="lbs">lbs</option>
            </select>
          </div>
        );
      case "REPS":
        return (
          <input
            className="border border-black dark:border-slate-700 rounded px-1 h-10 w-full min-w-0 text-base text-center font-bold dark:bg-slate-800"
            disabled={set.completed}
            min={0}
            onChange={handleValueIntChange(columnIndex)}
            pattern="[0-9]*"
            placeholder=""
            type="number"
            value={valuesInt[columnIndex] ?? ""}
          />
        );
      case "BODYWEIGHT":
        return (
          <input
            className="border border-black dark:border-slate-700 rounded px-1 h-10 w-full min-w-0 text-base text-center font-bold dark:bg-slate-800"
            disabled={set.completed}
            placeholder=""
            readOnly
            value="✔"
          />
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={`w-full py-4 flex flex-col gap-2 rounded-xl shadow-sm mb-3 relative px-2 sm:px-4 transition-all duration-500 ${
        set.completed
          ? "bg-green-50/50 dark:bg-green-950/20 border-2 border-green-300 dark:border-green-800"
          : "bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/50"
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <div
          className={`text-white text-xs font-bold px-3 py-1 rounded-full shadow transition-all duration-500 ${
            set.completed
              ? "bg-green-500 dark:bg-green-700 dark:text-green-100"
              : "bg-blue-500 dark:bg-blue-900 dark:text-blue-300"
          }`}
        >
          {set.completed ? "✓" : ""} SET {setIndex + 1}
        </div>
        <Button
          aria-label="Supprimer la série"
          className="bg-red-100 hover:bg-red-200 dark:bg-red-900/30 dark:hover:bg-red-900/60 text-red-600 dark:text-red-300 rounded-full p-1 h-8 w-8 flex items-center justify-center shadow transition"
          disabled={set.completed}
          onClick={onRemove}
          type="button"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      {/* Columns of types: two per row on phones, one row of equal columns on md+ */}
      <div className={cn("grid gap-x-2 gap-y-4 w-full md:flex md:flex-row", types.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
        {types.map((type, columnIndex) => {
          // An option is available if it's not used by another column, OR it's the current column's type.
          const availableTypes = AVAILABLE_WORKOUT_SET_TYPES.filter((option) => !types.includes(option) || option === type);

          return (
            <div className="flex flex-col min-w-0 md:flex-1" key={columnIndex}>
              <div className="flex items-center w-full gap-1 mb-1">
                <select
                  className="border border-black dark:border-slate-700 rounded font-bold px-1 py-2 text-base w-full bg-white dark:bg-slate-800 dark:text-gray-200 min-w-0 h-10 "
                  disabled={set.completed}
                  onChange={handleTypeChange(columnIndex)}
                  value={type}
                >
                  {availableTypes.map((availableType) => (
                    <option key={availableType} value={availableType}>
                      {typeLabels[availableType]}
                    </option>
                  ))}
                </select>
                {types.length > 1 && (
                  <Button
                    className="p-1 h-auto bg-red-500 hover:bg-red-600 dark:bg-red-900 dark:hover:bg-red-800 flex-shrink-0"
                    onClick={() => removeColumn(columnIndex)}
                    size="small"
                    variant="destructive"
                  >
                    <Minus className="h-3 w-3" />
                  </Button>
                )}
              </div>
              {renderInputForType(type, columnIndex)}
            </div>
          );
        })}
      </div>

      {/* Add column button */}
      {types.length < MAX_WORKOUT_SET_COLUMNS && !set.completed && (
        <div className="flex w-full justify-start mt-1">
          <Button
            className="font-bold px-4 py-2 text-sm rounded-xl w-full md:w-auto mt-2"
            disabled={set.completed}
            onClick={addColumn}
            variant="outline"
          >
            <Plus className="h-4 w-4" />
            {t("workout_builder.session.add_column")}
          </Button>
        </div>
      )}

      {/* Validate while editing, Edit once completed */}
      <div className="flex gap-2 w-full mt-2">
        {set.completed ? (
          <Button
            className="bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-gray-200 dark:border-slate-600 font-bold px-4 py-2 text-sm rounded-xl flex-1 border border-gray-300"
            onClick={handleEdit}
            variant="outline"
          >
            {t("commons.edit")}
          </Button>
        ) : (
          <Button className="dark:text-white font-bold px-4 py-2 text-sm rounded-xl flex-1" onClick={onFinish} variant="default">
            {t("workout_builder.session.finish_set")}
          </Button>
        )}
      </div>
    </div>
  );
}

const DECIMAL_DRAFT = /^\d*([.,]\d*)?$/;

// Text input with a local draft so "62." or "62," survives re-renders (the session timer
// re-renders every second, and a controlled type="number" input drops a trailing separator).
function WeightInput({
  value,
  disabled,
  onValueChange,
}: {
  value: number | undefined;
  disabled: boolean;
  onValueChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(value ? String(value) : "");
  const draftValue = Number.parseFloat(draft.replace(",", ".")) || 0;
  const shown = draftValue === (value ?? 0) ? draft : value ? String(value) : "";

  return (
    <input
      className="border border-black dark:border-slate-700 rounded px-1 h-10 w-1/2 min-w-0 text-base text-center font-bold dark:bg-slate-800"
      disabled={disabled}
      inputMode="decimal"
      onChange={(e) => {
        const next = e.target.value;
        if (!DECIMAL_DRAFT.test(next)) return;
        setDraft(next);
        onValueChange(Number.parseFloat(next.replace(",", ".")) || 0);
      }}
      placeholder=""
      type="text"
      value={shown}
    />
  );
}
