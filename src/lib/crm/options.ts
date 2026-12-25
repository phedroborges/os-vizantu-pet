// As mesmas respostas do formulário do site: assim o que a equipe marca à mão e
// o que chega sozinho contam juntos.
export const BUSINESS_TYPES = ["Pet shop", "Banho e tosa", "Consultório", "Clínica", "Hospital veterinário", "Hotel pet", "Creche", "Outro"];
export const TEAMS = ["Só eu", "2 a 3", "4 a 10", "11 a 20", "Mais de 20"];
export const REVENUES = ["Até R$ 50 mil", "R$ 50 mil a R$ 80 mil", "R$ 80 mil a R$ 150 mil", "R$ 150 mil a R$ 300 mil", "Mais de R$ 300 mil"];
export const PAINS = ["Falta de cliente novo (gerar demanda)", "Cliente que não volta (recompra)", "Horário vazio na agenda", "Atendimento da equipe no WhatsApp (treinamento)", "Não sei de onde vem o cliente", "Google e Instagram desorganizados", "Outro"];
export const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
export const MONTHS = [3, 6, 12];
/** O que marcou antes continua na lista, mesmo que não esteja mais entre as opções. */
export const withValue = (options: string[], value: string | string[] | null) => [...new Set([...options, ...(Array.isArray(value) ? value : value ? [value] : [])])];
