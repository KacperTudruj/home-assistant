export interface Persona {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly systemPrompt: string;
}

export interface PersonaCatalog {
    list(): readonly Persona[];
    findById(id: string): Persona | undefined;
}
