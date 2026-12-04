export interface Metadata {
  title: string;
  author: string;
  date: string;
}

export interface Plot {
  name: string;
  size: number;
}

export interface Individual {
  name: string;
  equivalentDiameterM: number;
  heightM: number;
  speciesIndex: number;
  stems: number[];
}

export interface Survey {
  kind: "survey";
  metadata: Metadata;
  location: string;
  areaPerPlotM2: number;
  header: {
    state: string;
    municipality: string;
    institution: string;
    coordinates: string;
    altitude: string;
    plotWidthM: number;
    plotLengthM: number;
    reservedLines: [string, string];
  };
  measurement: "perimeter" | "diameter";
  measurementUnit: "cm" | "m" | "mm";
  families: string[];
  species: { name: string; familyIndex: number | null }[];
  plots: Plot[];
  individuals: Individual[];
}

export interface Matrix {
  kind: "matrix";
  metadata: Metadata;
  speciesLabel: string;
  sampleLabel: string;
  species: string[];
  samples: string[];
  values: number[][];
}

export type Dataset = Survey | Matrix;
