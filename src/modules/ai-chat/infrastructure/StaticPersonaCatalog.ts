import {Persona, PersonaCatalog} from '../domain/PersonaCatalog';
import {ziomek} from './personas/ziomek';

export class StaticPersonaCatalog implements PersonaCatalog {
    private readonly personas: readonly Persona[] = [ziomek];

    list(): readonly Persona[] {
        return this.personas;
    }

    findById(id: string): Persona | undefined {
        return this.personas.find(persona => persona.id === id);
    }
}
