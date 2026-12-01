/**
 * The part of Carbone 3.2.3 (Apache-2.0, https://github.com/carboneio/carbone) the application uses: the documented
 * `set` and `render` of the embedded Node API. The package ships no declarations.
 */
declare module 'carbone' {
  interface CarboneSettings {
    tempPath?: string;
    templatePath?: string;
    lang?: string;
    timezone?: string;
  }
  interface CarboneRenderOptions {
    lang?: string;
    timezone?: string;
    reportName?: string;
    translations?: Record<string, Record<string, string>>;
  }
  const carbone: {
    set(settings: CarboneSettings): void;
    render(
      template: string,
      data: unknown,
      options: CarboneRenderOptions,
      callback: (error: unknown, result: Buffer | string) => void,
    ): void;
  };
  export default carbone;
}
